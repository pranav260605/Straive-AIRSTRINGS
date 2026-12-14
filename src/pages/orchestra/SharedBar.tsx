import { useEffect, useRef } from 'react';
import type { KeyMode } from '../../synth/music';

interface Props {
  getSpectrum: () => Uint8Array | null;
  bpm: number;
  onBpm: (bpm: number) => void;
  timerText: string;
  canStart: boolean;
  running: boolean;
  onStart: () => void;
  onStop: () => void;
  keyMode: KeyMode;
  onKey: (m: KeyMode) => void;
  muted: boolean;
  onMute: () => void;
  myVolume: number;
  onMyVolume: (v: number) => void;
  remoteVolume: number;
  onRemoteVolume: (v: number) => void;
  /** per-player live indicators for the strip under the spectrum */
  players: { label: string; accent: 'guitar' | 'synth'; connected: boolean; sound: boolean; camera: boolean; you?: boolean }[];
  presenting: boolean;
  audioStatus: string;
}

/** SHARED PERFORMANCE: the combined spectrum of both instruments, plus the shared transport. */
export function SharedBar(p: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const getRef = useRef(p.getSpectrum);
  getRef.current = p.getSpectrum;

  useEffect(() => {
    const canvas = ref.current!;
    let raf = 0;
    const smooth = new Float32Array(56);
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(10, Math.floor(r.width));
      const h = Math.max(10, Math.floor(r.height));
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
      const g = canvas.getContext('2d')!;
      g.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
      g.clearRect(0, 0, w, h);
      const data = getRef.current();
      const n = smooth.length;
      const bw = w / n;
      for (let i = 0; i < n; i++) {
        let v = 0;
        if (data) {
          // log-spaced bins: 40 Hz … ~9 kHz sits where music lives
          const lo = Math.floor(Math.pow(i / n, 1.8) * data.length * 0.42);
          const hi = Math.max(lo + 1, Math.floor(Math.pow((i + 1) / n, 1.8) * data.length * 0.42));
          let m = 0;
          for (let k = lo; k < hi; k++) m = Math.max(m, data[k]);
          v = m / 255;
        }
        smooth[i] += (v - smooth[i]) * 0.35;
        const idle = 0.04 + 0.025 * Math.sin(t / 700 + i * 0.5);
        const amp = Math.max(idle, smooth[i]);
        const bh = amp * h * 0.92;
        const hue = 195 + (i / n) * 100;
        g.fillStyle = `hsla(${hue},100%,${58 + amp * 14}%,${0.45 + amp * 0.55})`;
        const x = i * bw + bw * 0.18;
        const bwid = bw * 0.64;
        g.beginPath();
        g.roundRect(x, h / 2 - bh / 2, bwid, bh, bwid / 2);
        g.fill();
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <footer className={'room-bottom' + (p.presenting ? ' compact' : '')}>
      <div className="shared-title">
        <span className="shared-label">SHARED PERFORMANCE</span>
        <span className="shared-sub">{p.audioStatus}</span>
      </div>
      <canvas ref={ref} className="spectrum" aria-label="Combined audio spectrum of both instruments" />
      <div className="shared-info">
        {p.players.map((pl) => (
          <span key={pl.label} className={`player-status ${pl.accent}`}>
            <span className={'dot ' + (pl.connected ? 'ok' : 'bad')} />
            <b>{pl.label}</b>
            {pl.you ? ' (you)' : ''}
            <em>{!pl.connected ? 'not connected' : pl.sound ? 'sound live' : 'no sound yet'}{pl.connected && !pl.camera ? ' · camera off' : ''}</em>
          </span>
        ))}
        <span className="big-stat"><small>BPM</small>{p.bpm}</span>
        <span className="big-stat"><small>TIME</small>{p.timerText}</span>
        <span className="big-stat"><small>KEY</small>{p.keyMode === 'major' ? 'C major' : 'A minor'}</span>
      </div>

      {!p.presenting && (
        <div className="shared-controls">
          {p.running ? (
            <button className="btn" onClick={p.onStop}>Stop</button>
          ) : (
            <button className="btn primary" disabled={!p.canStart} onClick={p.onStart}>Start performance (count-in)</button>
          )}
          <label className="bpm-field">
            BPM
            <input type="range" min={60} max={160} value={p.bpm} onChange={(e) => p.onBpm(Number(e.target.value))} />
          </label>
          <div className="seg" role="group" aria-label="Shared key">
            <button className={p.keyMode === 'major' ? 'on' : ''} onClick={() => p.onKey('major')}>C major</button>
            <button className={p.keyMode === 'minor' ? 'on' : ''} onClick={() => p.onKey('minor')}>A minor</button>
          </div>
          <label className="bpm-field">
            My volume
            <input type="range" min={0} max={1} step={0.02} value={p.myVolume} onChange={(e) => p.onMyVolume(Number(e.target.value))} />
          </label>
          <label className="bpm-field">
            Their volume
            <input type="range" min={0} max={1} step={0.02} value={p.remoteVolume} onChange={(e) => p.onRemoteVolume(Number(e.target.value))} />
          </label>
          <button className={'btn small' + (p.muted ? ' warn' : ' ghost')} aria-pressed={p.muted} onClick={p.onMute}>
            {p.muted ? 'Unmute my instrument' : 'Mute my instrument'}
          </button>
        </div>
      )}
    </footer>
  );
}
