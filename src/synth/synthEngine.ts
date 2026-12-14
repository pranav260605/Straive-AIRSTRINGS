import { midiToFreq } from '../audio/notes';
import { clamp } from '../utils/math';
import { DEFAULT_PRESET, presetById, type PresetId, type SynthPreset } from './presets';

interface Voice {
  midi: number;
  preset: SynthPreset;
  oscs: OscillatorNode[];
  amp: GainNode;
  lfo: OscillatorNode | null;
  releasing: boolean;
  stopAt: number;
}

export interface SynthParams {
  volume: number;
  muted: boolean;
}

const MAX_VOICES = 14;
/** Every parameter change goes through setTargetAtTime with one of these time constants — never a hard jump — so nothing clicks. */
const SMOOTH = 0.05;

/** A synthetic reverb tail: decaying stereo noise, darker as it ages. No sample files, no licences. */
function makeImpulse(ctx: BaseAudioContext, seconds = 3.2, decay = 2.6): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const coef = 0.15 + 0.8 * t; // more smoothing = darker later in the tail
      lp += (Math.random() * 2 - 1 - lp) * (1 - coef);
      d[i] = lp * Math.pow(1 - t, decay) * (i < 400 ? i / 400 : 1);
    }
  }
  return buf;
}

/**
 * Polyphonic Web Audio synthesizer with per-preset oscillator layers, ADSR envelopes, a smoothed
 * expression filter, and shared reverb + delay sends.
 *
 * Signal path:  voices → bus → expression gain → lowpass → ┬ dry ──────────────┐
 *                                                          ├ reverb send → convolver ┤→ compressor → master → analyser → speakers
 *                                                          └ delay send → feedback delay ┘
 * `getOutputNode()` is `master`, the node the orchestra taps for the outgoing WebRTC stream.
 */
export class SynthEngine {
  private ctx: AudioContext | null = null;
  private bus!: GainNode;
  private exprGain!: GainNode;
  private filter!: BiquadFilterNode;
  private reverbSend!: GainNode;
  private delaySend!: GainNode;
  private delayNode!: DelayNode;
  private master!: GainNode;
  private analyser!: AnalyserNode;
  private voices: Voice[] = [];
  private preset: SynthPreset = presetById(DEFAULT_PRESET);
  private params: SynthParams = { volume: 0.8, muted: false };
  private level = 0.6;
  private wave: Uint8Array<ArrayBuffer> | null = null;

  get ready(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }
  get state(): AudioContextState | 'uninitialised' {
    return this.ctx ? this.ctx.state : 'uninitialised';
  }
  get audioContext(): AudioContext | null {
    return this.ctx;
  }
  getOutputNode(): AudioNode | null {
    return this.master ?? null;
  }
  get presetId(): PresetId {
    return this.preset.id;
  }
  get activeNotes(): number[] {
    return this.voices.filter((v) => !v.releasing).map((v) => v.midi);
  }

  async init(): Promise<boolean> {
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
    this.exprGain = ctx.createGain();
    this.exprGain.gain.value = 0;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = this.preset.filter.base;
    this.filter.Q.value = this.preset.filter.q;

    const dry = ctx.createGain();
    dry.gain.value = 0.9;
    const conv = ctx.createConvolver();
    conv.buffer = makeImpulse(ctx);
    this.reverbSend = ctx.createGain();
    const reverbWet = ctx.createGain();
    reverbWet.gain.value = 0.8;

    this.delaySend = ctx.createGain();
    this.delayNode = ctx.createDelay(1.5);
    this.delayNode.delayTime.value = this.preset.delayTime;
    const fb = ctx.createGain();
    fb.gain.value = 0.38;
    const fbTone = ctx.createBiquadFilter();
    fbTone.type = 'lowpass';
    fbTone.frequency.value = 2400;
    const delayWet = ctx.createGain();
    delayWet.gain.value = 0.7;

    const mix = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 4;
    comp.attack.value = 0.01;
    comp.release.value = 0.25;
    this.master = ctx.createGain();
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyser.smoothingTimeConstant = 0.8;

    this.bus.connect(this.exprGain).connect(this.filter);
    this.filter.connect(dry).connect(mix);
    this.filter.connect(this.reverbSend).connect(conv).connect(reverbWet).connect(mix);
    this.filter.connect(this.delaySend).connect(this.delayNode);
    this.delayNode.connect(fbTone).connect(fb).connect(this.delayNode);
    this.delayNode.connect(delayWet).connect(mix);
    mix.connect(comp).connect(this.master).connect(this.analyser).connect(ctx.destination);
    this.applyParams(true);
    this.applyPresetFx(true);
  }

  setParams(p: Partial<SynthParams>) {
    this.params = { ...this.params, ...p };
    this.applyParams(false);
  }

  private applyParams(immediate: boolean) {
    if (!this.ctx) return;
    const v = this.params.muted ? 0 : clamp(this.params.volume, 0, 1) * 0.9;
    const t = this.ctx.currentTime;
    if (immediate) this.master.gain.value = v;
    else this.master.gain.setTargetAtTime(v, t, SMOOTH);
  }

  private applyPresetFx(immediate: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const p = this.preset;
    const set = (param: AudioParam, v: number, tc = 0.12) => (immediate ? (param.value = v) : param.setTargetAtTime(v, t, tc));
    set(this.reverbSend.gain, p.reverb);
    set(this.delaySend.gain, p.delay);
    set(this.delayNode.delayTime, p.delayTime, 0.25);
    set(this.filter.Q, p.filter.q);
    this.setExpression(this.level, immediate);
  }

  /** Switches sound. Held notes are released with their OWN preset's release tail, so the old sound fades while the new one blooms — no cut. */
  setPreset(id: PresetId, held: number[] = []) {
    const next = presetById(id);
    if (next.id === this.preset.id) return;
    for (const v of this.voices) if (!v.releasing) this.releaseVoice(v);
    this.preset = next;
    this.applyPresetFx(false);
    if (held.length) this.setNotes(held);
  }

  /** Expression 0..1 (right-hand height): loudness and filter brightness, smoothed. */
  setExpression(level: number, immediate = false) {
    this.level = clamp(level, 0, 1);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const amp = Math.pow(this.level, 1.6); // perceptual curve: the lower half stays genuinely soft
    const { base, max } = this.preset.filter;
    const cutoff = base * Math.pow(max / base, this.level);
    if (immediate) {
      this.exprGain.gain.value = amp;
      this.filter.frequency.value = cutoff;
    } else {
      this.exprGain.gain.setTargetAtTime(amp, t, 0.07);
      this.filter.frequency.setTargetAtTime(cutoff, t, 0.09);
    }
  }

  /**
   * Sets the set of notes that should currently sound. Notes already sounding are kept (no
   * retrigger → no repeated notes), notes no longer wanted are released, new ones attack.
   * Mono presets glide the single voice to the new pitch instead of retriggering.
   */
  setNotes(midis: number[]) {
    if (!this.ctx || !this.ready) return;
    const mono = this.preset.glide > 0;
    const active = this.voices.filter((v) => !v.releasing);
    if (mono && midis.length === 1 && active.length === 1 && active[0].preset.id === this.preset.id) {
      this.glideVoice(active[0], midis[0]);
      return;
    }
    for (const v of active) if (!midis.includes(v.midi) || v.preset.id !== this.preset.id) this.releaseVoice(v);
    const stillOn = new Set(this.voices.filter((v) => !v.releasing).map((v) => v.midi));
    for (const m of midis) if (!stillOn.has(m)) this.startVoice(m);
    this.reap();
  }

  releaseAll() {
    for (const v of this.voices) if (!v.releasing) this.releaseVoice(v);
  }

  private startVoice(midi: number) {
    const ctx = this.ctx!;
    const p = this.preset;
    const t = ctx.currentTime;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, t);
    const peak = p.gain;
    const { attack, decay, sustain } = p.env;
    amp.gain.linearRampToValueAtTime(peak, t + Math.max(0.008, attack));
    amp.gain.setTargetAtTime(peak * sustain, t + attack, Math.max(0.02, decay / 3));
    amp.connect(this.bus);

    const freq = midiToFreq(midi);
    let lfo: OscillatorNode | null = null;
    let lfoGain: GainNode | null = null;
    if (p.vibrato) {
      lfo = ctx.createOscillator();
      lfo.frequency.value = p.vibrato.rate;
      lfoGain = ctx.createGain();
      lfoGain.gain.value = p.vibrato.depth;
      lfo.connect(lfoGain);
      lfo.start(t);
    }
    const oscs = p.layers.map((l) => {
      const o = ctx.createOscillator();
      o.type = l.type;
      o.frequency.value = freq * l.ratio;
      o.detune.value = l.detune;
      if (lfoGain) lfoGain.connect(o.detune);
      const g = ctx.createGain();
      g.gain.value = l.gain;
      o.connect(g).connect(amp);
      o.start(t);
      return o;
    });
    this.voices.push({ midi, preset: p, oscs, amp, lfo, releasing: false, stopAt: Infinity });
    if (this.voices.length > MAX_VOICES) this.forceReap();
  }

  private glideVoice(v: Voice, midi: number) {
    if (v.midi === midi) return;
    const t = this.ctx!.currentTime;
    const tc = Math.max(0.01, v.preset.glide / 3);
    v.preset.layers.forEach((l, i) => v.oscs[i].frequency.setTargetAtTime(midiToFreq(midi) * l.ratio, t, tc));
    v.midi = midi;
  }

  private releaseVoice(v: Voice) {
    if (v.releasing) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const rel = Math.max(0.05, v.preset.env.release);
    v.releasing = true;
    v.amp.gain.cancelScheduledValues(t);
    v.amp.gain.setValueAtTime(v.amp.gain.value, t);
    v.amp.gain.setTargetAtTime(0, t, rel / 4);
    v.stopAt = t + rel * 2.2;
    for (const o of v.oscs) o.stop(v.stopAt);
    v.lfo?.stop(v.stopAt);
  }

  /** Drops voices whose release tail is over. */
  private reap() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.voices = this.voices.filter((v) => {
      if (v.releasing && now > v.stopAt + 0.05) {
        v.amp.disconnect();
        return false;
      }
      return true;
    });
  }

  /** Voice-stealing safety net: fade out (never cut) the oldest voices beyond the limit. */
  private forceReap() {
    const extra = this.voices.length - MAX_VOICES;
    for (const v of this.voices.slice(0, extra)) {
      if (!v.releasing) this.releaseVoice(v);
      const t = this.ctx!.currentTime;
      v.amp.gain.cancelScheduledValues(t);
      v.amp.gain.setValueAtTime(v.amp.gain.value, t);
      v.amp.gain.linearRampToValueAtTime(0, t + 0.06);
      v.stopAt = Math.min(v.stopAt, t + 0.08);
    }
  }

  /** Housekeeping — call about once a second. */
  tick() {
    this.reap();
  }

  /** Time-domain samples (0..255, 128 = silence) for the wave visualiser. */
  getWaveform(): Uint8Array<ArrayBuffer> | null {
    if (!this.analyser) return null;
    this.wave ??= new Uint8Array(this.analyser.fftSize);
    this.analyser.getByteTimeDomainData(this.wave);
    return this.wave;
  }

  async dispose() {
    for (const v of this.voices) {
      try {
        v.oscs.forEach((o) => o.stop());
        v.lfo?.stop();
      } catch {
        /* already stopped */
      }
    }
    this.voices = [];
    const ctx = this.ctx;
    this.ctx = null;
    try {
      await ctx?.close();
    } catch {
      /* already closed */
    }
  }
}
