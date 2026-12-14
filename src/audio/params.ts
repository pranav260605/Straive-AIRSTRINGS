import type { Settings } from '../types';

export const clamp = (v: number, lo: number, hi: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);

export interface AudioParams {
  volume: number;
  stringVolume: number;
  muted: boolean;
  reverb: number;
  echo: number;
  decay: number;
  brightness: number;
  sustain: number;
}

/** Validates / clamps audio parameters so the engine never receives NaN or out-of-range values. */
export function sanitizeAudioParams(p: Partial<AudioParams>, base: AudioParams): AudioParams {
  const pick = (v: number | undefined, fb: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, 0, 1) : fb);
  return {
    volume: pick(p.volume, base.volume),
    stringVolume: pick(p.stringVolume, base.stringVolume),
    muted: typeof p.muted === 'boolean' ? p.muted : base.muted,
    reverb: pick(p.reverb, base.reverb),
    echo: pick(p.echo, base.echo),
    decay: pick(p.decay, base.decay),
    brightness: pick(p.brightness, base.brightness),
    sustain: pick(p.sustain, base.sustain),
  };
}

export function audioParamsFromSettings(s: Settings): AudioParams {
  return {
    volume: s.volume,
    stringVolume: s.stringVolume,
    muted: s.muted,
    reverb: s.reverb,
    echo: s.echo,
    decay: s.decay,
    brightness: s.brightness,
    sustain: s.sustain,
  };
}

/** Master gain is capped well below 1 and passes through a limiter-style compressor. */
export function masterGainFor(volume: number, muted: boolean): number {
  return muted ? 0 : Math.pow(clamp(volume, 0, 1), 2) * 0.85;
}

/** Karplus-Strong loop gain (per round trip) from preset base gain and the Decay/Sustain controls. */
export function loopGainFor(base: number, decay: number, sustain: number): number {
  const d = clamp(decay, 0, 1);
  const s = clamp(sustain, 0, 1);
  const lo = Math.max(0.97, base - 0.012);
  const hi = Math.min(0.9996, base + 0.0025);
  const g = lo + (hi - lo) * (0.65 * d + 0.35 * s);
  return clamp(g, 0.9, 0.9997);
}
