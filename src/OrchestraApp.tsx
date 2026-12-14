import { useEffect, useRef, useState } from 'react';
import App from './App';
import { OrchestraLanding } from './pages/orchestra/OrchestraLanding';
import { PerformanceRoom } from './pages/orchestra/PerformanceRoom';
import { RoomLobby } from './pages/orchestra/RoomLobby';
import { PeerSession } from './network/peerSession';
import { realPeerFactory } from './network/realPeerFactory';
import type { InstrumentRole, RoomStatus } from './network/types';
import { normalizeRoomCode } from './network/roomCode';

type Screen = { kind: 'landing' } | { kind: 'solo-demo' } | { kind: 'lobby'; mode: 'create' | 'join'; code: string } | { kind: 'room'; code: string; role: InstrumentRole; isHost: boolean };

/**
 * Top-level screen router for Straive Gesture Orchestra. The original single-player AIRSTRINGS
 * app (`App`) is mounted unchanged for "Local demo" — nothing about it was touched to build this.
 *
 * Exactly ONE PeerSession is created per room attempt, here, and it survives the Lobby → Performance
 * Room transition unchanged (just handed down as a prop) — it is never destroyed and recreated
 * mid-room, which would otherwise race to re-register the host's deterministic peer id with
 * PeerJS's broker. The lobby only opens the data channel (room status, role hello/ack); the actual
 * audio/media call is attached later, once an instrument's AudioContext is running, from inside
 * PerformanceRoom via `session.attachLocalStream(...)`.
 */
export default function OrchestraApp() {
  const [screen, setScreen] = useState<Screen>(() => {
    const m = /[#&]room=([A-Z0-9]+)/i.exec(location.hash);
    return m ? { kind: 'lobby', mode: 'join', code: normalizeRoomCode(m[1]) } : { kind: 'landing' };
  });
  const sessionRef = useRef<PeerSession | null>(null);
  const [lobbyStatus, setLobbyStatus] = useState<RoomStatus>('idle');
  const [lobbyDetail, setLobbyDetail] = useState('');
  const [remoteRole, setRemoteRole] = useState<InstrumentRole | null>(null);
  const [roleConflict, setRoleConflict] = useState(false);

  const leaveRoom = () => {
    sessionRef.current?.leave();
    sessionRef.current = null;
    setLobbyStatus('idle');
    setLobbyDetail('');
    setRemoteRole(null);
    setRoleConflict(false);
    setScreen({ kind: 'landing' });
  };

  useEffect(() => () => sessionRef.current?.leave(), []);

  if (screen.kind === 'landing') {
    return (
      <OrchestraLanding
        onCreate={() => setScreen({ kind: 'lobby', mode: 'create', code: '' })}
        onJoin={(code) => setScreen({ kind: 'lobby', mode: 'join', code: normalizeRoomCode(code) })}
        onLocalDemo={() => setScreen({ kind: 'solo-demo' })}
      />
    );
  }
  if (screen.kind === 'solo-demo') return <App onExitToOrchestra={() => setScreen({ kind: 'landing' })} />;

  if (screen.kind === 'lobby') {
    const role: InstrumentRole = screen.mode === 'create' ? 'guitar' : 'synth';
    const isHost = screen.mode === 'create';
    return (
      <RoomLobby
        mode={screen.mode}
        initialCode={screen.code}
        status={lobbyStatus}
        statusDetail={lobbyDetail}
        role={role}
        remoteRole={remoteRole}
        roleConflict={roleConflict}
        onLeave={leaveRoom}
        onStart={(code) => {
          const session = new PeerSession(
            {
              onStatus: (s, detail) => {
                setLobbyStatus(s);
                setLobbyDetail(detail ?? '');
                if (s === 'connected') setTimeout(() => setScreen({ kind: 'room', code, role, isHost }), 400);
              },
              onRemoteStream: () => undefined, // not relevant yet — PerformanceRoom installs the real handler
              onMessage: (msg) => {
                if (msg.type === 'hello' || msg.type === 'role-ack') setRemoteRole(msg.role);
              },
              onRoleConflict: () => setRoleConflict(true),
            },
            realPeerFactory,
          );
          sessionRef.current = session;
          if (isHost) void session.createRoom(code, role);
          else void session.joinRoom(code, role);
        }}
      />
    );
  }

  return <PerformanceRoom code={screen.code} role={screen.role} session={sessionRef.current!} onLeave={leaveRoom} />;
}
