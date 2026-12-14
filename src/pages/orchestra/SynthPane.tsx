import { memo, useEffect, useRef, useState } from 'react';
import { DEFAULT_SYNTH_SETTINGS, SynthController, type SynthSnapshot } from '../../synth/synthController';
import { keyForMode, type KeyMode } from '../../synth/music';
import { DEFAULT_PRESET, PRESETS } from '../../synth/presets';
import { PaneFrame } from './PaneFrame';

interface Props {
  onAudioReady: (ctx: AudioContext, output: AudioNode) => void;
  muted: boolean;
  volume?: number;
  keyMode: KeyMode;
  onCanvas?: (canvas: HTMLCanvasElement | null) => void;
  onCameraLive?: (live: boolean) => void;
  presenting?: boolean;
}

const EMPTY: SynthSnapshot = { camera: 'off', cameraMessage: '', audio: 'off', hands: 0, fps: 0, presetId: DEFAULT_PRESET, presetLabel: '', chordName: '—', noteNames: '', zone: null, level: 0, pinching: false };

/** The synthesizer player's pane: owns a SynthController (camera + hand tracking + synth engine + canvas). */
function SynthPaneImpl({ onAudioReady, muted, volume, keyMode, onCanvas, onCameraLive, presenting }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const ctrl = useRef<SynthController | null>(null);
  const reportedRef = useRef(false);
  const [snap, setSnap] = useState<SynthSnapshot>(EMPTY);

  useEffect(() => {
    const c = new SynthController(canvasRef.current!, videoRef.current!, { onSnapshot: setSnap });
    ctrl.current = c;
    c.applySettings({ ...DEFAULT_SYNTH_SETTINGS });
    onCanvas?.(canvasRef.current);
    return () => {
      onCanvas?.(null);
      c.destroy();
      ctrl.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    ctrl.current?.applySettings({ ...DEFAULT_SYNTH_SETTINGS, muted, ...(volume !== undefined ? { volume } : {}) });
  }, [muted, volume]);

  useEffect(() => {
    ctrl.current?.setKey(keyForMode(keyMode));
  }, [keyMode]);

  useEffect(() => {
    if (snap.audio === 'ready' && !reportedRef.current) {
      const ctx = ctrl.current?.engine.audioContext;
      const out = ctrl.current?.engine.getOutputNode();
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
    void ctrl.current?.ensureAudio();
    void ctrl.current?.startCamera();
  };

  return (
    <PaneFrame
      player={2}
      title="GESTURE SYNTHESIZER"
      accent="synth"
      presenting={presenting}
      badges={
        <>
          <span className={'chip' + (live ? ' ok' : '')}>{live ? `Camera live · ${snap.hands} hand${snap.hands === 1 ? '' : 's'}` : starting ? 'Starting…' : 'Camera off'}</span>
          <span className="chip synth-chip">{snap.zone !== null ? snap.chordName : 'Silent'}{snap.noteNames && snap.zone !== null ? ` · ${snap.noteNames}` : ''}</span>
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
          <div className="preset-row" role="group" aria-label="Synth sound">
            {PRESETS.map((p) => (
              <button key={p.id} className={'preset-btn' + (snap.presetId === p.id ? ' active' : '')} style={{ ['--hue' as string]: p.hue }} onClick={() => ctrl.current?.setPreset(p.id)} title={p.blurb}>
                {p.label}
              </button>
            ))}
          </div>
        </>
      }
      hint="Left hand: slide to pick the chord or note. Right hand: height = volume, pinch thumb + finger = next sound. No camera? Click and drag on the stage, or hold keys 1–7."
    >
      <video ref={videoRef} className="cam-source" playsInline muted aria-hidden="true" />
      <canvas ref={canvasRef} className="pane-canvas" role="img" aria-label="Gesture synthesizer" />
      {failed && (
        <div className="stage-overlay corner">
          <div className="overlay-card">
            <strong>Camera unavailable</strong>
            <span>{snap.cameraMessage}</span>
            <button className="btn small primary" onClick={start}>Try again</button>
            <span className="overlay-note">You can still play: click and drag on the stage, or hold keys 1–7.</span>
          </div>
        </div>
      )}
      {!live && !failed && (
        <div className="stage-overlay corner">
          <div className="overlay-card">
            <strong>{starting ? 'Starting camera…' : 'Player 2 — Gesture Synthesizer'}</strong>
            {!starting && <button className="btn primary" onClick={start}>Start camera + sound</button>}
          </div>
        </div>
      )}
    </PaneFrame>
  );
}

export const SynthPane = memo(SynthPaneImpl);
