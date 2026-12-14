import { useEffect, useState } from 'react';
import { ROLE_INFO, type InstrumentRole, type RoomStatus } from '../../network/types';
import { generateRoomCode, invitationUrl, isValidRoomCode, normalizeRoomCode } from '../../network/roomCode';

interface Props {
  mode: 'create' | 'join';
  initialCode?: string;
  status: RoomStatus;
  statusDetail: string;
  role: InstrumentRole;
  remoteRole: InstrumentRole | null;
  roleConflict: boolean;
  onStart: (code: string) => void;
  onLeave: () => void;
}

const STATUS_LABEL: Record<RoomStatus, string> = {
  idle: 'Idle',
  creating: 'Creating room…',
  waiting: 'Waiting for the other musician…',
  connecting: 'Connecting…',
  connected: 'Connected',
  reconnecting: 'Reconnecting…',
  disconnected: 'Disconnected',
  error: 'Connection error',
};

/** Pre-performance screen: shows/collects the room code, reports connection status, and only
 * hands off to the performance room once both players are actually connected. */
export function RoomLobby({ mode, initialCode, status, statusDetail, role, remoteRole, roleConflict, onStart, onLeave }: Props) {
  const [code] = useState(() => (mode === 'create' ? generateRoomCode() : normalizeRoomCode(initialCode ?? '')));
  const [joinCode, setJoinCode] = useState(code);
  const [copied, setCopied] = useState(false);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (mode === 'create' && !started) {
      setStarted(true);
      onStart(code);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const copy = () => {
    void navigator.clipboard?.writeText(invitationUrl(code)).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div className="lobby">
      <div className="lobby-card">
        <h1>STRAIVE GESTURE ORCHESTRA</h1>
        {mode === 'create' ? (
          <>
            <p>You are <b>Player 1 — Air Guitar</b>. Share this code (or the link) with your synthesizer player.</p>
            <div className="room-code-display">{code}</div>
            <button className="btn small" onClick={copy}>{copied ? 'Copied!' : 'Copy invitation link'}</button>
          </>
        ) : (
          <>
            <p>You will join as <b>Player 2 — Gesture Synthesizer</b>.</p>
            {!started && (
              <>
                <input className="room-code-input" value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} maxLength={8} />
                <button
                  className="btn primary"
                  disabled={!isValidRoomCode(joinCode)}
                  onClick={() => {
                    setStarted(true);
                    onStart(joinCode);
                  }}
                >
                  Join
                </button>
              </>
            )}
          </>
        )}

        {started && (
          <div className={'room-status status-' + status}>
            <span className="status-dot" />
            {STATUS_LABEL[status]}
            {statusDetail && status === 'error' ? ` — ${statusDetail}` : ''}
          </div>
        )}
        {roleConflict && <p className="room-warning">The other player already chose this role. Ask them to pick the other instrument, or rejoin as the other role.</p>}
        {remoteRole && status === 'connected' && (
          <div className="player-rows">
            <div className="player-row"><span className="dot ok" />PLAYER {ROLE_INFO[role].player} — {ROLE_INFO[role].upper} — CONNECTED (you)</div>
            <div className="player-row"><span className="dot ok" />PLAYER {ROLE_INFO[remoteRole].player} — {ROLE_INFO[remoteRole].upper} — CONNECTED</div>
          </div>
        )}
        <button className="btn ghost leave-btn" onClick={onLeave}>Leave</button>
      </div>
    </div>
  );
}
