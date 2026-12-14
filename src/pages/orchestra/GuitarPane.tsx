import { memo, useEffect, useRef, useState } from 'react';
import { InstrumentController, type Snapshot } from '../../engine/instrumentController';
import { DEFAULT_SETTINGS } from '../../config/constants';
import type { Settings } from '../../types';
import { PaneFrame } from './PaneFrame';

interface Props {
  /** Called once the guitar's AudioContext is running, with its output node + context, so the
   * orchestra layer can tap it into the outgoing WebRTC stream. Called at most once. */
  onAudioReady: (ctx: AudioContext, output: AudioNode) => void;
  muted: boolean;
  /** 0..1 — this player's own instrument level */
  volume?: number;
  /** hands the performance canvas to the room so it can be broadcast to the other player */
  onCanvas?: (canvas: HTMLCanvasElement | null) => void;
  onCameraLive?: (live: boolean) => void;
  presenting?: boolean;
}

const EMPTY: Snapshot = { mode: 'idle', camera: 'off', cameraMessage: '', audio: 'off', hands: 0, fps: 0, inferMs: 0, voices: 0, gesture: '', instrumentActive: false, notes: [], lastPluck: null, demo: null, calibrating: null, devices: [] };

/** The guitarist's pane inside a performance room: the SAME InstrumentController (Strings mode)
 * used by the standalone AIRSTRINGS app — nothing about the guitar engine itself changes here,
 * only the surrounding chrome (header, start button, stage sizing) is new. */
function GuitarPaneImpl({ onAudioReady, muted, volume, onCanvas, onCameraLive, presenting }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const ctrl = useRef<InstrumentController | null>(null);
  const reportedRef = useRef(false);
  const [snap, setSnap] = useState<Snapshot>(EMPTY);
  const [settings, setSettings] = useState<Settings>({ ...DEFAULT_SETTINGS, mode: 'strings' });

  useEffect(() => {
    const c = new InstrumentController(canvasRef.current!, videoRef.current!, { onSnapshot: setSnap, onCalibrated: () => undefined, onInstrumentCue: () => undefined });
    ctrl.current = c;
    c.applySettings(settings);
    onCanvas?.(canvasRef.current);
    return () => {
      onCanvas?.(null);
      c.destroy();
      ctrl.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    ctrl.current?.applySettings({ ...settings, muted, ...(volume !== undefined ? { volume } : {}) });
  }, [settings, muted, volume]);

  useEffect(() => {
    if (snap.audio === 'ready' && !reportedRef.current) {
      const ctx = ctrl.current?.getAudioContext();
      const out = ctrl.current?.getAudioOutputNode();
      if (ctx && out) {
        reportedRef.current = true;
        onAudioReady(ctx, out);
      }
    }
  }, [snap.audio, onAudioReady]);

  const live = snap.camera === 'live';
  useEffect(() => onCameraLive?.(live), [live, onCameraLive]);

  const starting = snap.camera === 'requesting' || snap.camera === 'loading-model';
  const failed = snap.camera === 'denied' || snap.camera === 'no-camera' || snap.camera === 'error';
  const start = () => {
    void ctrl.current?.ensureAudio(); // first, inside the click, so the browser lets the sound start
    void ctrl.current?.startCamera();
  };

  return (
    <PaneFrame
      player={1}
      title="AIR GUITAR"
      accent="guitar"
      presenting={presenting}
      badges={
        <>
          <span className={'chip' + (live ? ' ok' : '')}>{live ? `Camera live · ${snap.hands} hand${snap.hands === 1 ? '' : 's'}` : starting ? 'Starting…' : 'Camera off'}</span>
          {live && snap.gesture && <span className="chip">{snap.gesture}</span>}
        </>
      }
      controls={
        <>
          {live ? (
            <button className="btn small" onClick={() => ctrl.current?.stopCamera()}>Stop camera</button>
          ) : (
            <button className="btn small primary" onClick={start} disabled={starting}>{starting ? 'Starting…' : 'Start camera + sound'}</button>
          )}
          {snap.audio !== 'ready' && live && <button className="btn small ghost" onClick={() => void ctrl.current?.ensureAudio()}>Start sound</button>}
          <button className="btn small ghost" onClick={() => setSettings((s) => ({ ...s, instrument: s.instrument === 'acoustic' ? 'electric' : 'acoustic' }))}>
            {settings.instrument === 'acoustic' ? 'Switch to electric' : 'Switch to acoustic'}
          </button>
        </>
      }
      hint="Spread both hands apart, then pluck the glowing strings between them. No camera? Press A S D F G H J K."
    >
      <video ref={videoRef} className="cam-source" playsInline muted aria-hidden="true" />
      <canvas ref={canvasRef} className="pane-canvas" role="img" aria-label="Guitar strings" />
      {!live && (
        <div className="stage-overlay">
          <div className="overlay-card">
            <strong>{starting ? 'Starting camera…' : failed ? 'Camera unavailable' : 'Player 1 — Air Guitar'}</strong>
            <span>{failed ? snap.cameraMessage : starting ? 'Allow camera access if your browser asks.' : 'Both hands, strings in the air between them.'}</span>
            {!starting && (
              <button className="btn primary" onClick={start}>{failed ? 'Try again' : 'Start camera + sound'}</button>
            )}
            {failed && <span className="overlay-note">You can still play with the keys A S D F G H J K.</span>}
          </div>
        </div>
      )}
    </PaneFrame>
  );
}

export const GuitarPane = memo(GuitarPaneImpl);
