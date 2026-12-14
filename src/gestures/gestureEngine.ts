import type { GestureEvent, Hand, Pt, StageSize, StringLayout } from '../types';
import { clamp, dist, lerp, median, mix } from '../utils/math';
import { alongFraction, computeLayout, signedOffset } from './stringGeometry';

export interface GestureConfig {
  /** minimum perpendicular fingertip speed, in stage-heights per second */
  speedThreshold: number;
  cooldownMs: number;
  minTravelPx: number;
  rearmPx: number;
  fracLo: number;
  fracHi: number;
  createSpan: number;
  releaseSpan: number;
  createHoldMs: number;
  pinchOn: number;
  pinchOff: number;
  grabDistPx: number;
  bendMaxPx: number;
  bendMaxSemis: number;
}

export function configFromSensitivity(gestureSensitivity: number, calibratedSpeed: number | null): GestureConfig {
  const s = clamp(gestureSensitivity, 0, 1);
  return {
    speedThreshold: calibratedSpeed ?? lerp(0.8, 0.1, s),
    cooldownMs: 80,
    minTravelPx: 3,
    rearmPx: 10,
    fracLo: 0.04,
    fracHi: 0.96,
    createSpan: 0.22,
    releaseSpan: 0.12,
    createHoldMs: 200,
    pinchOn: 0.3,
    pinchOff: 0.45,
    grabDistPx: 28,
    bendMaxPx: 90,
    bendMaxSemis: 2,
  };
}

interface TipState {
  p: Pt;
  t: number;
  armed: boolean[];
}
interface PinchState {
  on: boolean;
  string: number | null;
}

export interface GestureOutput {
  events: GestureEvent[];
  layout: StringLayout | null;
  active: boolean;
  status: string;
}

/**
 * Turns hand landmark motion into musical events.
 * Pure logic (time is passed in), so thresholds, cooldowns and hysteresis are unit-testable.
 */
export class GestureEngine {
  cfg: GestureConfig;
  active = false;
  status = 'Show both hands';
  layout: StringLayout | null = null;
  grabs = new Map<number, number>(); // string -> bend amount (-1..1)
  private prevLayout: StringLayout | null = null;
  private spreadSince: number | null = null;
  private tips = new Map<string, TipState>();
  private lastTrig: number[] = [];
  private pinch = new Map<number, PinchState>();
  private samples: number[] | null = null;

  constructor(cfg: GestureConfig = configFromSensitivity(0.5, null)) {
    this.cfg = cfg;
  }

  setConfig(cfg: GestureConfig) {
    this.cfg = cfg;
  }

  startCalibration() {
    this.samples = [];
  }
  /** Ends calibration and returns the suggested speed threshold, or null when too few plucks were seen. */
  finishCalibration(): number | null {
    const s = this.samples;
    this.samples = null;
    if (!s || s.length < 3) return null;
    return clamp(median(s) * 0.45, 0.1, 0.9);
  }
  get calibrating() {
    return this.samples !== null;
  }

  private deactivate(events: GestureEvent[]) {
    if (this.active) events.push({ type: 'release' });
    for (const s of this.grabs.keys()) events.push({ type: 'bendEnd', string: s });
    this.grabs.clear();
    this.pinch.clear();
    this.tips.clear();
    this.active = false;
    this.layout = null;
    this.prevLayout = null;
    this.spreadSince = null;
  }

  update(hands: Hand[], tMs: number, stage: StageSize, midis: number[], cents: number): GestureOutput {
    const events: GestureEvent[] = [];
    if (hands.length < 2) {
      this.deactivate(events);
      this.status = hands.length === 1 ? 'One hand — show the second hand' : 'Show both hands';
      return { events, layout: null, active: false, status: this.status };
    }
    const [h1, h2] = hands;
    const spanFrac = dist(h1.palm, h2.palm) / Math.max(1, stage.w);
    const anyStale = h1.stale || h2.stale;

    if (!this.active) {
      if (!anyStale && spanFrac >= this.cfg.createSpan) {
        this.spreadSince ??= tMs;
        if (tMs - this.spreadSince >= this.cfg.createHoldMs) {
          this.active = true;
          events.push({ type: 'create' });
        } else this.status = 'Spread your hands apart…';
      } else {
        this.spreadSince = null;
        this.status = 'Spread your hands apart to create strings';
      }
    } else if (spanFrac < this.cfg.releaseSpan) {
      this.deactivate(events);
      this.status = 'Instrument released';
      return { events, layout: null, active: false, status: this.status };
    }

    if (!this.active) return { events, layout: null, active: false, status: this.status };

    const prev = this.layout;
    const layout = computeLayout(h1.palm, h2.palm, stage, midis, cents);
    this.prevLayout = prev && prev.strings.length === layout.strings.length ? prev : layout;
    this.layout = layout;
    if (this.lastTrig.length !== layout.strings.length) this.lastTrig = layout.strings.map(() => -1e9);
    this.status = 'Playing — pluck the strings';

    for (const h of hands) {
      if (h.stale) {
        for (let k = 0; k < 5; k++) this.tips.delete(`h${h.id}t${k}`);
        continue;
      }
      let ps = this.pinch.get(h.id);
      if (!ps) this.pinch.set(h.id, (ps = { on: false, string: null }));
      const was = ps.on;
      if (!ps.on && h.pinch < this.cfg.pinchOn) ps.on = true;
      else if (ps.on && h.pinch > this.cfg.pinchOff) ps.on = false;
      const pp = mix(h.tips[0], h.tips[1], 0.5);

      if (ps.on && !was) {
        let best = -1;
        let bestD = this.cfg.grabDistPx;
        for (const s of layout.strings) {
          const d = Math.abs(signedOffset(pp, s, layout.normal));
          const f = alongFraction(pp, s);
          if (d < bestD && f > this.cfg.fracLo && f < this.cfg.fracHi) {
            best = s.index;
            bestD = d;
          }
        }
        ps.string = best >= 0 ? best : null;
        if (ps.string !== null) {
          events.push({ type: 'pluck', string: ps.string, intensity: 0.6, at: pp, source: `hand${h.id}` });
          this.status = 'Bending string';
        }
      }
      if (ps.on && ps.string !== null) {
        const s = layout.strings[ps.string];
        const amount = clamp(signedOffset(pp, s, layout.normal) / this.cfg.bendMaxPx, -1, 1);
        this.grabs.set(ps.string, amount);
        events.push({ type: 'bend', string: ps.string, amount, semitones: amount * this.cfg.bendMaxSemis });
      }
      if (!ps.on && was && ps.string !== null) {
        const amount = this.grabs.get(ps.string) ?? 0;
        if (Math.abs(amount) > 0.15) {
          events.push({ type: 'pluck', string: ps.string, intensity: clamp(0.4 + 0.6 * Math.abs(amount), 0, 1), at: pp, source: `hand${h.id}` });
        }
        events.push({ type: 'bendEnd', string: ps.string });
        this.grabs.delete(ps.string);
        ps.string = null;
      }
      if (ps.on) {
        for (let k = 0; k < 5; k++) this.tips.delete(`h${h.id}t${k}`);
        continue; // no plucking while pinching
      }
      h.tips.forEach((tip, k) => events.push(...this.crossings(`h${h.id}t${k}`, tip, tMs, stage, 1, `hand${h.id}`)));
    }
    return { events, layout, active: true, status: this.status };
  }

  /** Mouse/touch pointer acting as a fingertip over a given (static) layout. */
  pointer(key: string, p: Pt | null, tMs: number, stage: StageSize, layout: StringLayout): GestureEvent[] {
    if (!p) {
      this.tips.delete(key);
      return [];
    }
    if (this.lastTrig.length !== layout.strings.length) this.lastTrig = layout.strings.map(() => -1e9);
    this.prevLayout = layout;
    return this.crossings(key, p, tMs, stage, 0.5, 'pointer', layout);
  }

  private crossings(key: string, p: Pt, t: number, stage: StageSize, speedScale: number, source: string, cur = this.layout!): GestureEvent[] {
    const prevL = key.startsWith('h') ? this.prevLayout ?? cur : cur;
    let st = this.tips.get(key);
    if (!st || cur.strings.length !== st.armed.length || t - st.t > 250) {
      this.tips.set(key, { p, t, armed: cur.strings.map(() => true) });
      return [];
    }
    const dt = Math.max(1, t - st.t) / 1000;
    const out: GestureEvent[] = [];
    const n = cur.normal;
    for (const s of cur.strings) {
      const ps = prevL.strings[s.index] ?? s;
      const s0 = signedOffset(st.p, ps, prevL.normal);
      const s1 = signedOffset(p, s, n);
      if (!st.armed[s.index]) {
        if (Math.abs(s1) >= this.cfg.rearmPx) st.armed[s.index] = true;
        continue;
      }
      if (!(s0 * s1 < 0)) continue;
      const travel = Math.abs(s1 - s0);
      if (travel < this.cfg.minTravelPx) continue;
      const v = travel / dt / Math.max(1, stage.h);
      if (this.samples) this.samples.push(v);
      if (v < this.cfg.speedThreshold * speedScale) continue;
      const q = { x: st.p.x + (p.x - st.p.x) * (s0 / (s0 - s1)), y: st.p.y + (p.y - st.p.y) * (s0 / (s0 - s1)) };
      const f = alongFraction(q, s);
      if (f < this.cfg.fracLo || f > this.cfg.fracHi) continue;
      if (t - this.lastTrig[s.index] < this.cfg.cooldownMs) continue;
      this.lastTrig[s.index] = t;
      st.armed[s.index] = false;
      out.push({ type: 'pluck', string: s.index, intensity: clamp(0.25 + v / 3.2, 0.25, 1), at: q, source });
    }
    st = this.tips.get(key)!;
    st.p = p;
    st.t = t;
    return out;
  }
}
