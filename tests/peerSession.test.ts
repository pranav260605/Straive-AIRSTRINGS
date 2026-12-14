import { describe, expect, it, vi } from 'vitest';
import { PeerSession, type MinimalDataConnection, type MinimalMediaConnection, type MinimalPeer, type PeerFactory } from '../src/network/peerSession';
import type { RoomMessage, RoomStatus } from '../src/network/types';

/** A tiny synchronous fake of the PeerJS surface PeerSession depends on, wired directly to a twin
 * fake on "the other side" so two PeerSession instances can be driven against each other with no
 * network, no timers and no async I/O — exercising the exact handshake/role-negotiation logic that
 * will run over real WebRTC in the browser. */
class FakePeer implements MinimalPeer {
  id: string;
  listeners = new Map<string, ((...a: never[]) => void)[]>();
  peer: FakePeer | null = null;
  dataLink: FakeDataConnection | null = null;
  constructor(id?: string) {
    this.id = id ?? `anon-${Math.random().toString(36).slice(2, 8)}`;
  }
  on(event: string, cb: (...a: never[]) => void) {
    (this.listeners.get(event) ?? this.listeners.set(event, []).get(event)!).push(cb);
  }
  emit(event: string, ...args: unknown[]) {
    for (const cb of this.listeners.get(event) ?? []) (cb as (...a: unknown[]) => void)(...args);
  }
  connect(id: string): MinimalDataConnection {
    const conn = new FakeDataConnection(this, id);
    this.dataLink = conn;
    queueMicrotask(() => this.peer?.emit('connection', conn.remoteSide()));
    return conn;
  }
  call(_id: string, stream: MediaStream): MinimalMediaConnection {
    const callerSide = new FakeMediaConnection(stream);
    const calleeSide = new FakeMediaConnection(null);
    callerSide.other = calleeSide;
    calleeSide.other = callerSide;
    queueMicrotask(() => this.peer?.emit('call', calleeSide));
    return callerSide;
  }
  destroy() {
    this.emit('close');
  }
  open() {
    queueMicrotask(() => this.emit('open'));
  }
}

class FakeDataConnection implements MinimalDataConnection {
  open = true;
  listeners = new Map<string, ((...a: never[]) => void)[]>();
  other: FakeDataConnection | null = null;
  constructor(
    public from: FakePeer,
    public to: string,
  ) {}
  on(event: string, cb: (...a: never[]) => void) {
    (this.listeners.get(event) ?? this.listeners.set(event, []).get(event)!).push(cb);
  }
  emit(event: string, ...args: unknown[]) {
    for (const cb of this.listeners.get(event) ?? []) (cb as (...a: unknown[]) => void)(...args);
  }
  send(data: unknown) {
    queueMicrotask(() => this.other?.emit('data', data));
  }
  close() {
    this.emit('close');
    this.other?.emit('close');
  }
  remoteSide(): FakeDataConnection {
    const twin = new FakeDataConnection(this.from, this.from.id);
    twin.other = this;
    this.other = twin;
    queueMicrotask(() => {
      this.emit('open');
      twin.emit('open');
    });
    return twin;
  }
}

class FakeMediaConnection implements MinimalMediaConnection {
  listeners = new Map<string, ((...a: never[]) => void)[]>();
  other: FakeMediaConnection | null = null;
  constructor(public outgoingStream: MediaStream | null) {}
  on(event: string, cb: (...a: never[]) => void) {
    (this.listeners.get(event) ?? this.listeners.set(event, []).get(event)!).push(cb);
  }
  emit(event: string, ...args: unknown[]) {
    for (const cb of this.listeners.get(event) ?? []) (cb as (...a: unknown[]) => void)(...args);
  }
  // Mirrors real PeerJS: the callee must `answer()` with their own stream before either side
  // receives the other's media — the caller's `call` only gets a 'stream' event once answered.
  answer(stream?: MediaStream) {
    this.outgoingStream = stream ?? this.outgoingStream ?? ({} as MediaStream);
    const otherConn = this.other;
    queueMicrotask(() => {
      otherConn?.emit('stream', this.outgoingStream as MediaStream);
      if (otherConn?.outgoingStream) this.emit('stream', otherConn.outgoingStream);
    });
  }
  close() {
    this.emit('close');
  }
}

function pairedFactories(): [PeerFactory, PeerFactory] {
  let host: FakePeer | null = null;
  const hostFactory: PeerFactory = (id) => {
    host = new FakePeer(id);
    host.open();
    return host;
  };
  const guestFactory: PeerFactory = (id) => {
    const guest = new FakePeer(id);
    guest.peer = host;
    host!.peer = guest;
    guest.open();
    return guest;
  };
  return [hostFactory, guestFactory];
}

const fakeStream = () => ({}) as MediaStream;

function makeSession(factory: PeerFactory) {
  const statuses: RoomStatus[] = [];
  const messages: RoomMessage[] = [];
  const streams: MediaStream[] = [];
  const conflicts = vi.fn();
  const session = new PeerSession(
    {
      onStatus: (s) => statuses.push(s),
      onMessage: (m) => messages.push(m),
      onRemoteStream: (s) => streams.push(s),
      onRoleConflict: conflicts,
    },
    factory,
  );
  return { session, statuses, messages, streams, conflicts };
}

async function flush(n = 6) {
  for (let i = 0; i < n; i++) await Promise.resolve();
}

describe('PeerSession — room creation and joining', () => {
  it('host reaches "waiting" as soon as its peer opens, before anyone joins', async () => {
    const [hostFactory] = pairedFactories();
    const host = makeSession(hostFactory);
    await host.session.createRoom('AB3CD', 'guitar');
    host.session.attachLocalStream(fakeStream());
    await flush();
    expect(host.statuses).toContain('waiting');
    expect(host.session.isHost).toBe(true);
  });

  it('two complementary roles connect, exchange hello/role-ack, and both reach "connected"', async () => {
    const [hostFactory, guestFactory] = pairedFactories();
    const host = makeSession(hostFactory);
    const guest = makeSession(guestFactory);
    await host.session.createRoom('AB3CD', 'guitar');
    host.session.attachLocalStream(fakeStream());
    await flush();
    await guest.session.joinRoom('AB3CD', 'synth');
    guest.session.attachLocalStream(fakeStream());
    await flush(12);

    expect(host.statuses).toContain('connected');
    expect(guest.statuses).toContain('connected');
    expect(host.session.remoteRole).toBe('synth');
    expect(guest.session.remoteRole).toBe('guitar');
    expect(host.session.bothRolesKnown).toBe(true);
    expect(guest.session.bothRolesKnown).toBe(true);
    expect(host.conflicts).not.toHaveBeenCalled();
    expect(guest.conflicts).not.toHaveBeenCalled();
  });

  it('each side receives the others remote audio stream exactly once', async () => {
    const [hostFactory, guestFactory] = pairedFactories();
    const host = makeSession(hostFactory);
    const guest = makeSession(guestFactory);
    await host.session.createRoom('AB3CD', 'guitar');
    host.session.attachLocalStream(fakeStream());
    await flush();
    await guest.session.joinRoom('AB3CD', 'synth');
    guest.session.attachLocalStream(fakeStream());
    await flush(12);
    expect(host.streams).toHaveLength(1);
    expect(guest.streams).toHaveLength(1);
  });

  it('two players picking the SAME role get a conflict instead of silently double-booking an instrument', async () => {
    const [hostFactory, guestFactory] = pairedFactories();
    const host = makeSession(hostFactory);
    const guest = makeSession(guestFactory);
    await host.session.createRoom('AB3CD', 'guitar');
    host.session.attachLocalStream(fakeStream());
    await flush();
    await guest.session.joinRoom('AB3CD', 'guitar');
    guest.session.attachLocalStream(fakeStream());
    await flush(12);
    expect(host.conflicts).toHaveBeenCalledTimes(1);
  });

  it('arbitrary application messages (e.g. transport/BPM) are delivered after connection', async () => {
    const [hostFactory, guestFactory] = pairedFactories();
    const host = makeSession(hostFactory);
    const guest = makeSession(guestFactory);
    await host.session.createRoom('AB3CD', 'guitar');
    host.session.attachLocalStream(fakeStream());
    await flush();
    await guest.session.joinRoom('AB3CD', 'synth');
    guest.session.attachLocalStream(fakeStream());
    await flush(12);
    host.session.send({ type: 'transport', action: 'start', bpm: 100, startAt: 12345 });
    await flush();
    expect(guest.messages.some((m) => m.type === 'transport' && m.startAt === 12345)).toBe(true);
  });

  it('sending before the data channel is open is a safe no-op, not a throw', () => {
    const [hostFactory] = pairedFactories();
    const host = makeSession(hostFactory);
    expect(() => host.session.send({ type: 'bpm', bpm: 90 })).not.toThrow();
  });

  it('leave() tears down the connection and returns status to idle', async () => {
    const [hostFactory, guestFactory] = pairedFactories();
    const host = makeSession(hostFactory);
    const guest = makeSession(guestFactory);
    await host.session.createRoom('AB3CD', 'guitar');
    host.session.attachLocalStream(fakeStream());
    await flush();
    await guest.session.joinRoom('AB3CD', 'synth');
    guest.session.attachLocalStream(fakeStream());
    await flush(12);
    guest.session.leave();
    expect(guest.session.status).toBe('idle');
    expect(guest.statuses.at(-1)).toBe('idle');
  });

  it('surfaces peer errors as an "error" status rather than throwing', async () => {
    let capturedPeer: FakePeer | null = null;
    const factory: PeerFactory = (id) => {
      capturedPeer = new FakePeer(id);
      capturedPeer.open();
      return capturedPeer;
    };
    const host = makeSession(factory);
    await host.session.createRoom('AB3CD', 'guitar');
    host.session.attachLocalStream(fakeStream());
    await flush();
    expect(() => capturedPeer!.emit('error', new Error('ICE failed'))).not.toThrow();
    expect(host.statuses.at(-1)).toBe('error');
  });

  it('a refreshed guest (second incoming connection) replaces the first without flagging the room as disconnected', async () => {
    const [hostFactory, guestFactory] = pairedFactories();
    const host = makeSession(hostFactory);
    const guest1 = makeSession(guestFactory);
    await host.session.createRoom('AB3CD', 'guitar');
    host.session.attachLocalStream(fakeStream());
    await flush();
    await guest1.session.joinRoom('AB3CD', 'synth');
    guest1.session.attachLocalStream(fakeStream());
    await flush(12);
    expect(host.session.status).toBe('connected');
    host.statuses.length = 0;
    host.messages.length = 0;

    // the guest refreshes the page: a brand-new session knocks on the same room
    const guest2 = makeSession(guestFactory);
    await guest2.session.joinRoom('AB3CD', 'synth');
    guest2.session.attachLocalStream(fakeStream());
    await flush(14);

    expect(host.session.status).toBe('connected');
    expect(host.statuses.at(-1)).toBe('connected');
    expect(host.session.remoteRole).toBe('synth');
    expect(host.messages.some((m) => m.type === 'hello')).toBe(true); // it introduced itself again
    expect(guest2.session.remoteRole).toBe('guitar'); // and learned the host's role again
  });
});
