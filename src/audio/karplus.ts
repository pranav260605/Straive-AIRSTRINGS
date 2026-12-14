/**
 * Karplus-Strong style plucked-string synthesis (pure function, no Web Audio dependency, fully testable).
 *
 * A short burst of (shaped) noise circulates through a delay line whose length sets the pitch.
 * A weighted two-point average filter inside the loop removes high frequencies a little more on
 * every pass, so the string darkens and fades like a real one.
 *
 * To keep pitch exact the buffer is rendered with an integer delay length and the Web Audio
 * `playbackRate` corrects the tiny remaining error (this also makes live pitch bending trivial).
 */
export interface KSOptions {
  /** loop (round-trip) gain, 0.9 .. 0.9997 */
  loopGain: number;
  /** 0 = dark (strong averaging) .. 1 = bright (almost no averaging) */
  brightness: number;
  /** excitation position along the string, 0..0.5 (comb filter on the noise burst) */
  pickPosition: number;
  excitation: 'noise' | 'soft';
  seed?: number;
}

export function delayLengthFor(freq: number, sampleRate: number): number {
  return Math.max(2, Math.round(sampleRate / freq));
}

/** Seconds until the loop decays by 60 dB (capped). */
export function decayTime(loopGain: number, delayLen: number, sampleRate: number, cap = 5): number {
  const trips = Math.log(0.001) / Math.log(loopGain);
  return Math.min(cap, Math.max(0.4, (trips * delayLen) / sampleRate));
}

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

export function renderKarplusStrong(delayLen: number, sampleRate: number, seconds: number, o: KSOptions): Float32Array {
  const n = Math.max(1, Math.floor(seconds * sampleRate));
  const out = new Float32Array(n);
  const rand = rng(o.seed ?? 1234567);
  const line = new Float32Array(delayLen);

  for (let i = 0; i < delayLen; i++) line[i] = rand() * 2 - 1;
  if (o.excitation === 'soft') {
    // one-pole smoothing of the burst: rounder, less pick noise
    let z = 0;
    for (let i = 0; i < delayLen; i++) {
      z += 0.45 * (line[i] - z);
      line[i] = z * 1.6;
    }
  }
  // pick-position comb: x[i] - x[i - k]
  const k = Math.max(1, Math.floor(delayLen * Math.min(0.5, Math.max(0.02, o.pickPosition))));
  const copy = Float32Array.from(line);
  for (let i = 0; i < delayLen; i++) line[i] = copy[i] - copy[(i - k + delayLen) % delayLen] * 0.9;
  // normalise burst
  let peak = 0;
  for (let i = 0; i < delayLen; i++) peak = Math.max(peak, Math.abs(line[i]));
  const norm = peak > 0 ? 0.9 / peak : 1;
  for (let i = 0; i < delayLen; i++) line[i] *= norm;

  const b = Math.min(1, Math.max(0, o.brightness));
  const wSelf = 0.5 + 0.5 * b; // weight of the current sample
  const wNext = 1 - wSelf;
  let idx = 0;
  for (let i = 0; i < n; i++) {
    const cur = line[idx];
    const next = line[(idx + 1) % delayLen];
    out[i] = cur;
    line[idx] = (wSelf * cur + wNext * next) * o.loopGain;
    idx = (idx + 1) % delayLen;
  }
  // gentle fade-out of the last 80 ms to avoid clicks
  const fade = Math.min(n, Math.floor(0.08 * sampleRate));
  for (let i = 0; i < fade; i++) out[n - 1 - i] *= i / fade;
  return out;
}
