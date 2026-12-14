import { PRESETS } from '../config/constants';
import type { InstrumentId, SwayParams } from '../types';
import { clamp, loopGainFor, masterGainFor, sanitizeAudioParams, type AudioParams } from './params';
import { decayTime, delayLengthFor, renderKarplusStrong } from './karplus';

interface SwayDrone {
  osc: [OscillatorNode, OscillatorNode];
  filter: BiquadFilterNode;
  gain: GainNode;
}
/** Negative pseudo-string-indices used for Sway/Wave ribbon touches, so they share the same
 * voice pool / stealing / cap as string plucks without colliding with real string indices (0..11). */
const SWAY_SLOTS = 6;

/** Logarithmic interpolation, appropriate for filter cutoff / pitch-like ranges. */
function lerpFreq(lo: number, hi: number, t: number): number {
  return lo * Math.pow(hi / lo, Math.min(1, Math.max(0, t)));
}

interface Voice {
  string: number;
  gain: GainNode;
  rate: AudioParam[];
  baseRates: number[];
  sources: AudioScheduledSourceNode[];
  endAt: number;
  started: number;
}

const MAX_VOICES = 24;
const MAX_CACHE = 48;

const DEFAULT_PARAMS: AudioParams = { volume: 0.75, stringVolume: 0.9, muted: false, reverb: 0.3, echo: 0, decay: 0.6, brightness: 0.55, sustain: 0.5 };

/**
 * Polyphonic plucked-string engine on top of the Web Audio API.
 * Must be initialised from a user gesture (browser autoplay policy): call `init()` inside a click/key handler.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private bus!: GainNode;
  private body!: BiquadFilterNode;
  private shaper!: WaveShaperNode;
  private dry!: GainNode;
  private reverbSend!: GainNode;
  private wet!: GainNode;
  private echoSend!: GainNode;
  private master!: GainNode;
  private analyser!: AnalyserNode;
  private voices: Voice[] = [];
  private cache = new Map<string, AudioBuffer>();
  private params: AudioParams = { ...DEFAULT_PARAMS };
  private instrument: InstrumentId = 'acoustic';
  private drone: SwayDrone | null = null;
  /** total plucks accepted (useful for QA / diagnostics) */
  pluckCount = 0;

  get ready(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }
  get state(): AudioContextState | 'uninitialised' {
    return this.ctx ? this.ctx.state : 'uninitialised';
  }
  get activeVoices(): number {
    this.reap();
    return this.voices.length;
  }

  async init(): Promise<boolean> {
    if (typeof window === 'undefined') return false;
    try {
      if (!this.ctx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return false;
        this.ctx = new Ctor({ latencyHint: 'interactive' });
        this.build(this.ctx);
      }
      if (this.ctx.state !== 'running') await this.ctx.resume();
      return this.ctx.state === 'running';
    } catch {
      return false;
    }
  }

  private build(ctx: AudioContext) {
    this.bus = ctx.createGain();
    this.body = ctx.createBiquadFilter();
    this.body.type = 'peaking';
    this.shaper = ctx.createWaveShaper();
    this.dry = ctx.createGain();
    this.reverbSend = ctx.createGain();
    const convolver = ctx.createConvolver();
    convolver.buffer = this.makeImpulse(ctx, 2.4);
    this.wet = ctx.createGain();
    this.echoSend = ctx.createGain();
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.28;
    const fb = ctx.createGain();
    fb.gain.value = 0.38;
    const fbFilter = ctx.createBiquadFilter();
    fbFilter.type = 'lowpass';
    fbFilter.frequency.value = 2800;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 12;
    comp.ratio.value = 8;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    this.master = ctx.createGain();
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.smoothingTimeConstant = 0.78;

    this.bus.connect(this.body);
    this.body.connect(this.shaper);
    this.shaper.connect(this.dry);
    this.dry.connect(comp);
    this.shaper.connect(this.reverbSend);
    this.reverbSend.connect(convolver);
    convolver.connect(this.wet);
    this.wet.connect(comp);
    this.shaper.connect(this.echoSend);
    this.echoSend.connect(delay);
    delay.connect(fbFilter);
    fbFilter.connect(fb);
    fb.connect(delay);
    fbFilter.connect(comp);
    comp.connect(this.master);
    this.master.connect(this.analyser);
    this.analyser.connect(ctx.destination);
    this.applyAll();
  }

  private makeImpulse(ctx: AudioContext, seconds: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    return buf;
  }

  private driveCurve(amount: number): Float32Array<ArrayBuffer> | null {
    if (amount <= 0) return null;
    const n = 1024;
    const curve = new Float32Array(n);
    const k = amount * 40;
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
    }
    return curve;
  }

  private applyAll() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const p = this.params;
    const spec = PRESETS[this.instrument];
    this.master.gain.setTargetAtTime(masterGainFor(p.volume, p.muted), t, 0.015);
    this.wet.gain.setTargetAtTime(p.reverb * 0.95, t, 0.05);
    this.dry.gain.setTargetAtTime(1 - p.reverb * 0.35, t, 0.05);
    this.reverbSend.gain.setTargetAtTime(1, t, 0.05);
    this.echoSend.gain.setTargetAtTime(p.echo * 0.6, t, 0.05);
    this.body.frequency.setTargetAtTime(spec.bodyFreq, t, 0.02);
    this.body.gain.setTargetAtTime(spec.bodyGain, t, 0.02);
    this.body.Q.value = 0.9;
    this.shaper.curve = this.driveCurve(spec.drive);
  }

  setParams(p: Partial<AudioParams>) {
    this.params = sanitizeAudioParams(p, this.params);
    this.applyAll();
  }

  setInstrument(id: InstrumentId) {
    this.instrument = id;
    this.applyAll();
  }

  getAnalyser(): AnalyserNode | null {
    return this.ctx ? this.analyser : null;
  }

  /** Taps the engine's output (post-mix, pre-destination) so it can also be fed into an outgoing
   * network stream (Straive Gesture Orchestra) without affecting local monitoring — Web Audio
   * nodes support multiple simultaneous outgoing connections, so this is additive, not a reroute. */
  getOutputNode(): AudioNode | null {
    return this.ctx ? this.master : null;
  }

  get audioContext(): AudioContext | null {
    return this.ctx;
  }

  private reap() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.voices = this.voices.filter((v) => v.endAt > now);
  }

  private release(v: Voice, fade: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    v.gain.gain.cancelScheduledValues(t);
    v.gain.gain.setValueAtTime(v.gain.gain.value, t);
    v.gain.gain.linearRampToValueAtTime(0, t + fade);
    v.endAt = Math.min(v.endAt, t + fade + 0.02);
    for (const s of v.sources) {
      try {
        s.stop(t + fade + 0.02);
      } catch {
        /* already stopped */
      }
    }
  }

  private getBuffer(delayLen: number, loopGain: number, brightness: number, spec = PRESETS[this.instrument]): AudioBuffer {
    const ctx = this.ctx!;
    const key = `${this.instrument}|${delayLen}|${loopGain.toFixed(4)}|${brightness.toFixed(2)}`;
    const hit = this.cache.get(key);
    if (hit) {
      this.cache.delete(key);
      this.cache.set(key, hit);
      return hit;
    }
    const seconds = decayTime(loopGain, delayLen, ctx.sampleRate, 4);
    const data = renderKarplusStrong(delayLen, ctx.sampleRate, seconds, {
      loopGain,
      brightness,
      pickPosition: spec.pickPosition,
      excitation: spec.excitation,
      seed: (delayLen * 7919) ^ 0x9e3779b1,
    });
    const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
    buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
    this.cache.set(key, buf);
    if (this.cache.size > MAX_CACHE) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    return buf;
  }

  /** Trigger a string. `freq` in Hz, `intensity` 0..1. Returns false if audio is not running. */
  pluck(stringIndex: number, freq: number, intensity: number): boolean {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !Number.isFinite(freq) || freq < 20 || freq > 8000) return false;
    const spec = PRESETS[this.instrument];
    const p = this.params;
    const t = ctx.currentTime;
    const level = Math.pow(clamp(intensity, 0.05, 1), 1.15) * p.stringVolume * 0.55;

    this.reap();
    for (const v of this.voices) if (v.string === stringIndex) this.release(v, 0.05);
    while (this.voices.length >= MAX_VOICES) {
      const oldest = this.voices.reduce((a, b) => (a.started <= b.started ? a : b));
      this.release(oldest, 0.03);
      this.voices = this.voices.filter((v) => v !== oldest);
    }

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const cutoff = clamp(spec.cutoff * (0.3 + 1.4 * p.brightness), Math.max(400, freq * 1.5), 16000);
    filter.frequency.value = cutoff;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    filter.connect(gain);
    gain.connect(this.bus);

    const sources: AudioScheduledSourceNode[] = [];
    const rate: AudioParam[] = [];
    const baseRates: number[] = [];
    let endAt: number;

    if (spec.kind === 'ks') {
      const delayLen = delayLengthFor(freq, ctx.sampleRate);
      const loopGain = loopGainFor(spec.loopGain, p.decay, p.sustain);
      const lb = clamp(0.5 * spec.loopBrightness + 0.5 * p.brightness, 0, 1);
      const buf = this.getBuffer(delayLen, loopGain, lb);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const base = freq / (ctx.sampleRate / delayLen);
      src.playbackRate.value = base;
      src.connect(filter);
      src.start(t);
      sources.push(src);
      rate.push(src.playbackRate);
      baseRates.push(base);
      gain.gain.linearRampToValueAtTime(level, t + 0.002);
      endAt = t + buf.duration / base;
      src.stop(endAt + 0.05);
    } else {
      const attack = spec.attack ?? 0.01;
      const rel = (spec.release ?? 0.8) * (0.5 + p.sustain + p.decay * 0.5);
      const hold = spec.wave === 'sawtooth' ? 0.5 + p.sustain * 1.5 : 0.05;
      const detunes = spec.wave === 'sawtooth' ? [-8, 8] : [0, 1200];
      for (const d of detunes) {
        const osc = ctx.createOscillator();
        osc.type = d === 1200 ? 'triangle' : (spec.wave ?? 'sine');
        osc.frequency.value = freq;
        osc.detune.value = d;
        const mix = ctx.createGain();
        mix.gain.value = d === 1200 ? 0.35 : 0.5;
        osc.connect(mix);
        mix.connect(filter);
        osc.start(t);
        sources.push(osc);
        rate.push(osc.detune);
        baseRates.push(d);
      }
      filter.frequency.setValueAtTime(cutoff, t);
      if (spec.wave !== 'sawtooth') filter.frequency.exponentialRampToValueAtTime(Math.max(500, cutoff * 0.18), t + 0.35 + p.decay * 0.4);
      gain.gain.linearRampToValueAtTime(level * 0.6, t + attack);
      gain.gain.setValueAtTime(level * 0.6, t + attack + hold);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + rel);
      endAt = t + attack + hold + rel + 0.05;
      for (const s of sources) s.stop(endAt);
    }

    const voice: Voice = { string: stringIndex, gain, rate, baseRates, sources, endAt, started: t };
    sources[0].onended = () => {
      try {
        filter.disconnect();
        gain.disconnect();
        for (const s of sources) s.disconnect();
      } catch {
        /* nodes already disconnected */
      }
    };
    this.voices.push(voice);
    this.pluckCount++;
    return true;
  }

  // ---------- Sway / Wave ribbon mode (additive; reuses the pluck voice pool and shared bus) ----------

  /** Discrete touch/pluck of the ribbon at a given frequency. `slot` (0..5) lets several touch points ring independently. */
  swayPluck(freq: number, intensity: number, slot = 0): boolean {
    return this.pluck(-1 - clamp(Math.round(slot), 0, SWAY_SLOTS - 1), freq, intensity);
  }

  /** Starts the continuous ribbon drone. Call from a user gesture, after `init()`. No-op if already running. */
  startSwayDrone() {
    const ctx = this.ctx;
    if (!ctx || this.drone) return;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 800;
    filter.Q.value = 0.7;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const mk = (detune: number) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = 220;
      o.detune.value = detune;
      o.connect(filter);
      o.start();
      return o;
    };
    const osc: [OscillatorNode, OscillatorNode] = [mk(-6), mk(6)];
    filter.connect(gain);
    gain.connect(this.bus);
    this.drone = { osc, filter, gain };
  }

  /** Smoothly stops and tears down the ribbon drone (safe to call even if not running). */
  stopSwayDrone() {
    const d = this.drone;
    if (!d || !this.ctx) {
      this.drone = null;
      return;
    }
    const t = this.ctx.currentTime;
    d.gain.gain.cancelScheduledValues(t);
    d.gain.gain.setTargetAtTime(0, t, 0.08);
    for (const o of d.osc) {
      try {
        o.stop(t + 0.4);
      } catch {
        /* already stopped */
      }
    }
    this.drone = null;
  }

  /** Continuously updates the ribbon drone's pitch/brightness/level from smoothed Sway/Wave motion. */
  setSwayDroneParams(p: SwayParams, rootFreq: number, warmth: number, level: number) {
    const d = this.drone;
    if (!d || !this.ctx) return;
    const t = this.ctx.currentTime;
    const glideSemitones = p.glide * 5;
    const freq = clamp(rootFreq * Math.pow(2, glideSemitones / 12), 30, 4000);
    d.osc[0].frequency.setTargetAtTime(freq, t, 0.08);
    d.osc[1].frequency.setTargetAtTime(freq, t, 0.08);
    const bright = clamp(warmth * 0.6 + (p.sway * 0.5 + 0.5) * 0.4 + p.tension * 0.3, 0, 1);
    d.filter.frequency.setTargetAtTime(lerpFreq(300, 4200, bright), t, 0.06);
    const pulse = 0.65 + 0.35 * Math.sin(t * (2 + p.waveRate * 10));
    const target = this.params.muted ? 0 : clamp(level, 0, 1) * this.params.stringVolume * 0.22 * pulse;
    d.gain.gain.setTargetAtTime(target, t, 0.05);
  }

  get swayDroneActive(): boolean {
    return !!this.drone;
  }

  /** Bend all voices ringing on a string by `semitones` (±). Pass 0 to reset. */
  bend(stringIndex: number, semitones: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const f = Math.pow(2, clamp(semitones, -4, 4) / 12);
    for (const v of this.voices) {
      if (v.string !== stringIndex) continue;
      v.rate.forEach((p, i) => {
        const isDetune = this.instrumentIsSynth();
        const target = isDetune ? v.baseRates[i] + semitones * 100 : v.baseRates[i] * f;
        p.setTargetAtTime(target, t, 0.02);
      });
    }
  }

  private instrumentIsSynth() {
    return PRESETS[this.instrument].kind === 'synth';
  }

  /** Silence everything immediately (used on blur / camera loss). */
  panic() {
    for (const v of this.voices) this.release(v, 0.04);
    this.voices = [];
    this.stopSwayDrone();
  }

  async dispose() {
    this.panic();
    this.cache.clear();
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx && ctx.state !== 'closed') {
      try {
        await ctx.close();
      } catch {
        /* ignore */
      }
    }
  }
}
