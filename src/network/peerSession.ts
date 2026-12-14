import type { InstrumentRole, RoomMessage, RoomStatus } from './types';
import { peerIdForRoom } from './roomCode';

/** The minimal surface PeerSession needs from a PeerJS `DataConnection`. Lets tests substitute a
 * fake implementation instead of opening a real WebRTC connection. */
export interface MinimalDataConnection {
  readonly open: boolean;
  send(data: unknown): void;
  close(): void;
  on(event: 'open' | 'data' | 'close' | 'error', cb: (...args: never[]) => void): void;
}
/** The minimal surface PeerSession needs from a PeerJS `MediaConnection`. */
export interface MinimalMediaConnection {
  answer(stream?: MediaStream): void;
  close(): void;
  on(event: 'stream' | 'close' | 'error', cb: (...args: never[]) => void): void;
}
/** The minimal surface PeerSession needs from a PeerJS `Peer`. */
export interface MinimalPeer {
  readonly id: string;
  /** Present on a real PeerJS Peer: true while the broker connection is down but the peer is not destroyed. */
  readonly disconnected?: boolean;
  readonly destroyed?: boolean;
  /** Re-registers with the broker after `disconnected` (real PeerJS only). */
  reconnect?(): void;
  connect(id: string): MinimalDataConnection;
  call(id: string, stream: MediaStream): MinimalMediaConnection;
  destroy(): void;
  on(event: 'open' | 'connection' | 'call' | 'disconnected' | 'close' | 'error', cb: (...args: never[]) => void): void;
}
export type PeerFactory = (id?: string) => MinimalPeer;

export interface PeerSessionCallbacks {
  onStatus: (status: RoomStatus, detail?: string) => void;
  onRemoteStream: (stream: MediaStream) => void;
  onMessage: (msg: RoomMessage) => void;
  /** The other player chose the same role we did — surfaced so the UI can ask them to switch. */
  onRoleConflict: () => void;
}

/**
 * Orchestrates one two-player room over PeerJS (WebRTC data + media), independent of any
 * particular instrument. The host's peer id is deterministic from the room code so a guest can
 * reach them through PeerJS's free public broker with no backend of our own; once connected,
 * audio and data flow directly peer-to-peer. `factory` is injectable so the connection/role
 * negotiation logic below can be unit-tested without opening a real network connection.
 */
export class PeerSession {
  status: RoomStatus = 'idle';
  role: InstrumentRole | null = null;
  remoteRole: InstrumentRole | null = null;
  isHost = false;

  private peer: MinimalPeer | null = null;
  private data: MinimalDataConnection | null = null;
  private media: MinimalMediaConnection | null = null;
  private localStream: MediaStream | null = null;
  private hostId: string | null = null;
  private pendingCall: MinimalMediaConnection | null = null;
  private helloSent = false;
  private helloReceived = false;
  private rejoinTimer = 0;
  private rejoinAttempts = 0;
  private leaving = false;

  constructor(
    private cb: PeerSessionCallbacks,
    private factory: PeerFactory,
  ) {}

  /** Swaps which callbacks receive future events — used when the same session (and its underlying
   * connection) is handed from the lobby screen to the performance room, so events that arrive
   * after that handoff reach the new owner instead of a component that has since unmounted. */
  setCallbacks(cb: PeerSessionCallbacks) {
    this.cb = cb;
  }

  private setStatus(s: RoomStatus, detail?: string) {
    this.status = s;
    this.cb.onStatus(s, detail);
  }

  /**
   * Opens this player's Peer and the data channel (room status, role hello/ack, BPM/transport
   * messages) ONLY. No media call is made yet — that happens in `attachLocalStream`, once this
   * player's own instrument audio is actually running. This lets the SAME session (and, for the
   * host, the SAME deterministic peer id) live across the lobby and the performance room without
   * ever being destroyed and recreated, which would otherwise race to re-register that id with
   * PeerJS's broker.
   */
  async createRoom(code: string, role: InstrumentRole): Promise<void> {
    this.isHost = true;
    this.role = role;
    this.setStatus('creating');
    const peer = this.factory(peerIdForRoom(code));
    this.peer = peer;
    peer.on('open', () => this.setStatus('waiting'));
    peer.on('connection', (conn: MinimalDataConnection) => this.attachData(conn));
    peer.on('call', (call: MinimalMediaConnection) => {
      this.media = call;
      this.wireMedia(call);
      if (this.localStream) call.answer(this.localStream);
      else this.pendingCall = call; // answered once our own audio is ready (attachLocalStream)
    });
    peer.on('disconnected', () => this.onBrokerLost(peer));
    peer.on('close', () => this.setStatus('disconnected'));
    peer.on('error', (err: Error) => this.setStatus('error', err?.message ?? 'connection error'));
  }

  async joinRoom(code: string, role: InstrumentRole): Promise<void> {
    this.isHost = false;
    this.role = role;
    this.hostId = peerIdForRoom(code);
    this.setStatus('connecting');
    const peer = this.factory();
    this.peer = peer;
    peer.on('open', () => {
      this.attachData(peer.connect(this.hostId!));
      if (this.localStream) this.startCall();
    });
    peer.on('disconnected', () => this.onBrokerLost(peer));
    peer.on('close', () => this.setStatus('disconnected'));
    peer.on('error', (err: Error) => this.setStatus('error', err?.message ?? 'connection error'));
  }

  /** The public broker connection dropped (the direct player-to-player link, if up, is unaffected). Try to re-register. */
  private onBrokerLost(peer: MinimalPeer) {
    if (this.leaving || this.peer !== peer) return;
    // an established direct link keeps working without the broker; only flag it when we have no link
    if (!this.connected) this.setStatus('reconnecting');
    try {
      if (peer.disconnected && !peer.destroyed) peer.reconnect?.();
    } catch {
      /* best effort */
    }
  }

  /** Call once this player's own instrument AudioContext is running. Safe to call at any point
   * after createRoom/joinRoom — establishes (or answers) the media call using this stream,
   * whichever side becomes ready first. */
  attachLocalStream(stream: MediaStream) {
    this.localStream = stream;
    if (this.isHost) {
      if (this.pendingCall) {
        this.pendingCall.answer(stream);
        this.pendingCall = null;
      }
    } else if (this.peer && this.hostId && !this.media) {
      this.startCall();
    }
  }

  private startCall() {
    if (!this.peer || !this.hostId || !this.localStream) return;
    const call = this.peer.call(this.hostId, this.localStream);
    this.media = call;
    this.wireMedia(call);
  }

  private wireMedia(call: MinimalMediaConnection) {
    call.on('stream', (stream: MediaStream) => {
      if (this.media === call) this.cb.onRemoteStream(stream);
    });
    // a replaced (stale) call closing must not flag a healthy newer connection as disconnected
    call.on('close', () => {
      if (this.media === call) this.setStatus('disconnected');
    });
  }

  private attachData(conn: MinimalDataConnection) {
    const previous = this.data;
    this.data = conn;
    // a new connection (e.g. the other player refreshed their page) must introduce itself again
    this.helloSent = false;
    this.helloReceived = false;
    if (previous && previous !== conn) {
      try {
        previous.close();
      } catch {
        /* already closed */
      }
    }
    conn.on('open', () => {
      if (this.data !== conn) return;
      this.rejoinAttempts = 0;
      this.setStatus('connected');
      this.sendHello();
    });
    conn.on('data', (raw: unknown) => {
      if (this.data === conn) this.onData(raw as RoomMessage);
    });
    conn.on('close', () => {
      if (this.data !== conn || this.leaving) return;
      this.setStatus('disconnected');
      this.scheduleRejoin();
    });
    conn.on('error', (err: Error) => {
      if (this.data === conn) this.setStatus('error', err?.message ?? 'data channel error');
    });
    if (conn.open) {
      this.setStatus('connected');
      this.sendHello();
    }
  }

  /**
   * Guest side only: if the host's page was refreshed (or the link dropped) keep knocking on the
   * same room id for a while so the performance resumes by itself. The host never needs to — its
   * peer id stays registered and simply accepts the next incoming connection.
   */
  private scheduleRejoin() {
    if (this.isHost || this.leaving || !this.peer || !this.hostId) return;
    window.clearTimeout(this.rejoinTimer);
    this.rejoinTimer = window.setTimeout(() => this.rejoinTick(), 2200);
  }

  private rejoinTick() {
    const peer = this.peer;
    if (!peer || this.leaving || this.connected || peer.destroyed || !this.hostId) return;
    if (this.rejoinAttempts++ >= 30) return;
    try {
      if (peer.disconnected) peer.reconnect?.();
      const stale = this.media;
      this.media = null; // detach first so its close event is ignored
      stale?.close();
      this.attachData(peer.connect(this.hostId));
      if (this.localStream) this.startCall();
    } catch {
      /* the next tick tries again */
    }
    this.scheduleRejoin();
  }

  private sendHello() {
    if (this.helloSent || !this.role) return;
    this.helloSent = true;
    this.data?.send({ type: 'hello', role: this.role } satisfies RoomMessage);
  }

  private onData(msg: RoomMessage) {
    if (msg.type === 'hello') {
      this.helloReceived = true;
      if (msg.role === this.role) {
        this.cb.onRoleConflict();
        this.data?.send({ type: 'role-reject', reason: 'same-role' } satisfies RoomMessage);
        return;
      }
      this.remoteRole = msg.role;
      this.data?.send({ type: 'role-ack', role: this.role! } satisfies RoomMessage);
      this.cb.onMessage(msg);
      return;
    }
    if (msg.type === 'role-ack') {
      this.remoteRole = msg.role;
    }
    this.cb.onMessage(msg);
  }

  send(msg: RoomMessage) {
    if (this.data?.open) this.data.send(msg);
  }

  get connected(): boolean {
    return this.status === 'connected';
  }
  get bothRolesKnown(): boolean {
    return this.helloReceived && this.remoteRole !== null;
  }

  leave() {
    this.leaving = true;
    window.clearTimeout(this.rejoinTimer);
    try {
      this.send({ type: 'leave' });
    } catch {
      /* best effort */
    }
    this.data?.close();
    this.media?.close();
    this.peer?.destroy();
    this.data = null;
    this.media = null;
    this.peer = null;
    this.localStream = null;
    this.hostId = null;
    this.pendingCall = null;
    this.helloSent = false;
    this.helloReceived = false;
    this.remoteRole = null;
    this.setStatus('idle');
    this.leaving = false;
  }
}
