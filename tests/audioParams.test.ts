import { describe, expect, it } from 'vitest';
import { loopGainFor, masterGainFor, sanitizeAudioParams } from '../src/audio/params';
import { decayTime, delayLengthFor, renderKarplusStrong } from '../src/audio/karplus';

const base = { volume: 0.5, stringVolume: 0.5, muted: false, reverb: 0.2, echo: 0, decay: 0.5, brightness: 0.5, sustain: 0.5 };

describe('audio parameter validation', () => {
  it('clamps and rejects NaN', () => {
    const p = sanitizeAudioParams({ volume: 4, reverb: -1, decay: NaN }, base);
    expect(p.volume).toBe(1);
    expect(p.reverb).toBe(0);
    expect(p.decay).toBe(0.5);
  });
  it('caps master gain well below clipping and honours mute', () => {
    expect(masterGainFor(1, false)).toBeLessThanOrEqual(0.85);
    expect(masterGainFor(1, true)).toBe(0);
    expect(masterGainFor(9, false)).toBeLessThanOrEqual(0.85);
  });
  it('keeps loop gain stable (<1)', () => {
    for (const d of [0, 0.5, 1]) for (const s of [0, 1]) expect(loopGainFor(0.9985, d, s)).toBeLessThan(0.9998);
    expect(loopGainFor(0.99, 1, 1)).toBeGreaterThan(loopGainFor(0.99, 0, 0));
  });
});

describe('Karplus-Strong synthesis', () => {
  const sr = 44100;
  it('has the right delay length and decay time', () => {
    expect(delayLengthFor(441, sr)).toBe(100);
    expect(decayTime(0.999, 100, sr)).toBeGreaterThan(decayTime(0.99, 100, sr));
    expect(decayTime(0.99999, 100, sr, 5)).toBeLessThanOrEqual(5);
  });
  it('produces a bounded, decaying, deterministic signal', () => {
    const o = { loopGain: 0.996, brightness: 0.5, pickPosition: 0.2, excitation: 'noise' as const, seed: 7 };
    const a = renderKarplusStrong(100, sr, 1.5, o);
    const b = renderKarplusStrong(100, sr, 1.5, o);
    expect(a).toEqual(b);
    let peak = 0;
    for (const v of a) peak = Math.max(peak, Math.abs(v));
    expect(peak).toBeLessThanOrEqual(1.01);
    expect(peak).toBeGreaterThan(0.2);
    const rms = (from: number, to: number) => Math.sqrt(a.slice(from, to).reduce((s, v) => s + v * v, 0) / (to - from));
    expect(rms(0, 4410)).toBeGreaterThan(rms(sr, sr + 4410));
  });
  it('is periodic at the intended pitch', () => {
    const n = 100;
    const a = renderKarplusStrong(n, sr, 0.5, { loopGain: 0.9995, brightness: 1, pickPosition: 0.2, excitation: 'noise', seed: 3 });
    // after the first period the waveform repeats (with slight damping)
    let corr = 0, e1 = 0, e2 = 0;
    for (let i = 2000; i < 2000 + 500; i++) { corr += a[i] * a[i + n]; e1 += a[i] * a[i]; e2 += a[i + n] * a[i + n]; }
    expect(corr / Math.sqrt(e1 * e2)).toBeGreaterThan(0.95);
  });
});
