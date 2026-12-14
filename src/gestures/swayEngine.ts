import type { Hand, Pt, RibbonLayout, StageSize, SwayEvent, SwayParams } from '../types';
import { OneEuroFilter } from '../tracking/oneEuro';
import { clamp, dist, lerp, mix } from '../utils/math';
import { computeRibbon, ribbonFraction, ribbonOffset } from './ribbonGeometry';

export interface SwayConfig {
  createSpan: number;
  releaseSpan: number;
  createHoldMs: number;
  /** touch/crossing speed threshold (stage-heights/s), same units as the string gesture engine */
  speedThreshold: number;
  cooldownMs: number;
  minTravelPx: number;
  rearmPx: number;
  fracLo: number;
  fracHi: number;
  /** One Euro smoothing for the continuous sway/wave/glide parameters */
  minCutoff: number;
  beta: number;
}

export function swayConfigFromSensitivity(swaySensitivity: number, waveSensitivity: number): SwayConfig {
  const s = clamp(swaySensitivity, 0, 1);
  const w = clamp(waveSensitivity, 0, 1);
  return {
    createSpan: 0.22,
    releaseSpan: 0.12,
    createHoldMs: 200,
    speedThreshold: lerp(0.8, 0.1, w),
    cooldownMs: 90,
    minTravelPx: 3,
    rearmPx: 10,
    fracLo: 0.03,
    fracHi: 0.97,
    minCutoff: lerp(0.4, 2.2, s),
    beta: lerp(2, 14, s),
  };
}

export interface SwayOutput {
  events: SwayEvent[];
  ribbon: RibbonLayout | null;
  active: boolean;
  params: SwayParams;
  status: string;
}

/**
 * Sway / Wave gesture engine: a single glowing ribbon between the two palms, driven by three
 * continuous, smoothed motion signals (sway, waveRate, glide/tension) plus discrete touch/pluck
 * crossings of the ribbon's centreline. Mirrors GestureEngine's structure (pure, time passed in,
 * same create/release hysteresis) so it unit-tests the same way, but never shares mutable state
 * with it — the two engines can run side by side without interfering.
 */
export class SwayEngine {
  cfg: SwayConfig;
  active = false;
  status = 'Show both hands';
  ribbon: RibbonLayout | null = null;
  params: SwayParams = { sway: 0, waveRate: 0, glide: 0, tension: 0 };
  private spreadSince: number | null = null;
  private fx = new OneEuroFilter();
  private fSpan = new OneEuroFilter();
  private fWave = new OneEuroFilter();
  private fGlide = new OneEuroFilter();
  private prevSpanFrac: number | null = null;
  private centerY0: number | null = null;
  private tipArmed = new Map<string, boolean>();
  private tipPrev = new Map<string, { p: Pt; t: number }>();
  private lastTrig = -1e9;

  constructor(cfg: SwayConfig = swayConfigFromSensitivity(0.5, 0.5)) {
    this.cfg = cfg;
    this.applySmoothing();
  }

  setConfig(cfg: SwayConfig) {
    this.cfg = cfg;
    this.applySmoothing();
  }

  private applySmoothing() {
    for (const f of [this.fx, this.fSpan, this.fWave, this.fGlide]) {
      f.minCutoff = this.cfg.minCutoff;
      f.beta = this.cfg.beta;
    }
  }

  /** Recentres sway/glide reference without losing the ribbon (for a "recenter" UI action). */
  recenter() {
    this.fx.reset();
    this.fGlide.reset();
    this.centerY0 = null;
  }

  private deactivate(events: SwayEvent[]) {
    if (this.active) events.push({ type: 'ribbonRelease' });
    this.active = false;
    this.ribbon = null;
    this.spreadSince = null;
    this.prevSpanFrac = null;
    this.centerY0 = null;
    this.tipArmed.clear();
    this.tipPrev.clear();
    this.params = { sway: 0, waveRate: 0, glide: 0, tension: 0 };
  }

  update(hands: Hand[], tMs: number, stage: StageSize): SwayOutput {
    const events: SwayEvent[] = [];
    if (hands.length < 2) {
      this.deactivate(events);
      this.status = hands.length === 1 ? 'One hand — show the second hand' : 'Show both hands';
      return { events, ribbon: null, active: false, params: this.params, status: this.status };
    }
    const [h1, h2] = hands;
    const spanFrac = dist(h1.palm, h2.palm) / Math.max(1, stage.w);
    const anyStale = h1.stale || h2.stale;

    if (!this.active) {
      if (!anyStale && spanFrac >= this.cfg.createSpan) {
        this.spreadSince ??= tMs;
        if (tMs - this.spreadSince >= this.cfg.createHoldMs) {
          this.active = true;
          events.push({ type: 'ribbonCreate' });
        } else this.status = 'Spread your hands apart…';
      } else {
        this.spreadSince = null;
        this.status = 'Spread your hands apart to create the ribbon';
      }
    } else if (spanFrac < this.cfg.releaseSpan) {
      this.deactivate(events);
      this.status = 'Ribbon released';
      return { events, ribbon: null, active: false, params: this.params, status: this.status };
    }
    if (!this.active) return { events, ribbon: null, active: false, params: this.params, status: this.status };

    const ribbon = computeRibbon(h1.palm, h2.palm, stage);
    this.ribbon = ribbon;
    this.status = 'Playing — sway, drag or touch the ribbon';

    const center = mix(h1.palm, h2.palm, 0.5);
    this.centerY0 ??= center.y;
    const t = tMs / 1000;
    const swayRaw = clamp((center.x / stage.w - 0.5) * 2, -1, 1);
    const sway = this.fx.filter(swayRaw, t);
    const dSpan = this.prevSpanFrac === null ? 0 : (spanFrac - this.prevSpanFrac) / Math.max(1 / 240, 1 / 60);
    this.prevSpanFrac = spanFrac;
    const waveRate = this.fWave.filter(clamp(Math.abs(dSpan) * 2.2, 0, 1), t);
    const glideRaw = clamp(((center.y - this.centerY0) / Math.max(1, stage.h)) * 2.4, -1, 1);
    const glide = this.fGlide.filter(glideRaw, t);
    const tension = this.fSpan.filter(clamp(spanFrac / 0.85, 0, 1), t);
    this.params = { sway, waveRate, glide, tension };
    events.push({ type: 'ribbonParams', params: this.params });

    for (const h of hands) {
      if (h.stale) {
        for (let k = 0; k < 5; k++) this.tipPrev.delete(`h${h.id}t${k}`);
        continue;
      }
      h.tips.forEach((tip, k) => events.push(...this.crossing(`h${h.id}t${k}`, tip, tMs, stage, ribbon, `hand${h.id}`)));
    }
    return { events, ribbon, active: true, params: this.params, status: this.status };
  }

  /** Mouse/touch pointer acting as a touch point over the (possibly idle) ribbon. */
  pointer(key: string, p: Pt | null, tMs: number, stage: StageSize, ribbon: RibbonLayout): SwayEvent[] {
    if (!p) {
      this.tipPrev.delete(key);
      this.tipArmed.delete(key);
      return [];
    }
    return this.crossing(key, p, tMs, stage, ribbon, 'pointer');
  }

  private crossing(key: string, p: Pt, t: number, stage: StageSize, ribbon: RibbonLayout, source: string): SwayEvent[] {
    const prev = this.tipPrev.get(key);
    if (!prev || t - prev.t > 250) {
      this.tipPrev.set(key, { p, t });
      this.tipArmed.set(key, true);
      return [];
    }
    const dt = Math.max(1, t - prev.t) / 1000;
    const s0 = ribbonOffset(prev.p, ribbon);
    const s1 = ribbonOffset(p, ribbon);
    this.tipPrev.set(key, { p, t });
    const armed = this.tipArmed.get(key) ?? true;
    if (!armed) {
      if (Math.abs(s1) >= this.cfg.rearmPx) this.tipArmed.set(key, true);
      return [];
    }
    if (!(s0 * s1 < 0)) return [];
    const travel = Math.abs(s1 - s0);
    if (travel < this.cfg.minTravelPx) return [];
    const v = travel / dt / Math.max(1, stage.h);
    if (v < this.cfg.speedThreshold) return [];
    const q: Pt = { x: prev.p.x + (p.x - prev.p.x) * (s0 / (s0 - s1)), y: prev.p.y + (p.y - prev.p.y) * (s0 / (s0 - s1)) };
    const f = ribbonFraction(q, ribbon);
    if (f < this.cfg.fracLo || f > this.cfg.fracHi) return [];
    if (t - this.lastTrig < this.cfg.cooldownMs) return [];
    this.lastTrig = t;
    this.tipArmed.set(key, false);
    return [{ type: 'ribbonPluck', at: q, intensity: clamp(0.25 + v / 3.2, 0.25, 1), position: clamp(f, 0, 1), source }];
  }
}
