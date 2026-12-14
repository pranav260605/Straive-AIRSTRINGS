import { useEffect, useRef } from 'react';
import { ROLE_INFO, type InstrumentRole, type RoomStatus } from '../../network/types';
import { PaneFrame } from './PaneFrame';

interface Props {
  role: InstrumentRole;
  /** the other player's video track(s), as their own MediaStream, or null */
  stream: MediaStream | null;
  /** 'video' = the full split-screen tile; 'card' = compact status card (remote video not usable) */
  mode: 'video' | 'card';
  status: RoomStatus;
  /** what the other player says they are capturing */
  remoteCamera: boolean;
  remoteAudio: boolean;
  /** an audio stream from them has arrived and is playing */
  audioArrived: boolean;
  /** frames are really arriving (measured), reported upward so the layout follows reality */
  onFlowing: (flowing: boolean) => void;
  presenting?: boolean;
}

/**
 * The OTHER player. The <video> element is always mounted (so the instant frames start arriving
 * the room can switch to the split layout) but is only SHOWN when its picture is real: in 'card'
 * mode it is visually parked off the layout, never an empty black box.
 */
export function RemoteTile({ role, stream, mode, status, remoteCamera, remoteAudio, audioArrived, onFlowing, presenting }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const info = ROLE_INFO[role];
  const connected = status === 'connected';

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.srcObject = stream;
    if (stream) void el.play().catch(() => undefined);
  }, [stream]);

  // Measure whether frames are genuinely arriving: currentTime must keep advancing.
  useEffect(() => {
    const el = videoRef.current;
    let last = -1;
    let lastAdvance = 0;
    let flowing = false;
    const id = window.setInterval(() => {
      if (!el || !stream) {
        if (flowing) onFlowing((flowing = false));
        return;
      }
      if (el.paused) void el.play().catch(() => undefined);
      const t = el.currentTime;
      const now = performance.now();
      if (el.videoWidth > 0 && t !== last) lastAdvance = now;
      last = t;
      const ok = now - lastAdvance < 2500 && lastAdvance > 0;
      if (ok !== flowing) onFlowing((flowing = ok));
    }, 500);
    return () => {
      window.clearInterval(id);
      onFlowing(false);
    };
  }, [stream, onFlowing]);

  const dot = connected ? 'ok' : status === 'reconnecting' || status === 'waiting' ? 'warn' : 'bad';
  const statusText = connected ? 'Connected' : status === 'disconnected' ? 'Disconnected — waiting for them to rejoin' : status === 'reconnecting' ? 'Reconnecting…' : status === 'error' ? 'Connection problem' : 'Waiting…';

  return (
    <div className={`remote-tile ${mode}`}>
      <PaneFrame
        player={info.player}
        title={info.upper}
        accent={role}
        presenting={presenting}
        className="remote-pane"
        badges={
          <>
            <span className="chip ok">● Live video</span>
            <span className={'chip' + (audioArrived ? ' ok' : '')}>{audioArrived ? 'Sound live' : 'Sound starting…'}</span>
          </>
        }
      >
        <video ref={videoRef} className="remote-video" autoPlay playsInline muted aria-label={`${info.title} camera`} />
      </PaneFrame>

      {mode === 'card' && (
        <div className={`remote-card ${role}-card`}>
          <div className="rc-head">
            <span className="player-tag">PLAYER {info.player}</span>
            <strong>{info.upper}</strong>
          </div>
          <div className="rc-status">
            <span className={`dot ${dot}`} />
            {statusText}
          </div>
          <ul className="rc-list">
            <li>
              <span>Sound</span>
              <b className={audioArrived ? 'ok' : ''}>{audioArrived ? 'Live' : remoteAudio ? 'Connecting…' : 'Not started yet'}</b>
            </li>
            <li>
              <span>Camera</span>
              <b className={remoteCamera ? 'ok' : ''}>{remoteCamera ? 'On' : 'Off'}</b>
            </li>
          </ul>
          <div className={'rc-bars' + (audioArrived ? ' live' : '')} aria-hidden="true">
            {Array.from({ length: 14 }, (_, i) => (
              <i key={i} style={{ animationDelay: `${(i * 0.09).toFixed(2)}s` }} />
            ))}
          </div>
          <p className="rc-note">
            {!connected
              ? 'Your own camera has the main stage until they are back.'
              : remoteCamera
                ? 'Their video is not reaching this screen right now, so your own camera has the main stage. The combined sound is still live.'
                : 'Their camera is off, so your own camera has the main stage. Both pictures appear side by side as soon as they start theirs.'}
          </p>
        </div>
      )}
    </div>
  );
}
