import { describe, expect, it } from 'vitest';
import { GestureEngine, configFromSensitivity } from '../src/gestures/gestureEngine';
import { synthLandmarks } from '../src/demo/demoDirector';
import { makeHand } from '../src/tracking/handModel';
import { computeLayout } from '../src/gestures/stringGeometry';
import type { Hand, Pt } from '../src/types';

const stage = { w: 1000, h: 600 };
const midis = [60, 62, 64, 67, 69, 72, 74, 76];
const K = 60;

function hands(span: number, opts: { staleRight?: boolean; indexTip?: Pt; pinchTips?: boolean } = {}): Hand[] {
  const lp = { x: 500 - span / 2, y: 300 };
  const rp = { x: 500 + span / 2, y: 300 };
  const l = synthLandmarks(lp, K);
  const r = synthLandmarks(rp, K);
  if (opts.indexTip) r[8] = opts.indexTip;
  if (opts.pinchTips) r[4] = { x: r[8].x + 3, y: r[8].y + 3 };
  return [makeHand(1, l, false, true), makeHand(2, r, !!opts.staleRight, true)];
}

function activate(g: GestureEngine, t0 = 0, span = 600) {
  let t = t0;
  for (let i = 0; i < 12; i++) { g.update(hands(span), t, stage, midis, 0); t += 33; }
  return t;
}

/** drive the right index fingertip vertically through the layout at 'speed' px per frame */
function sweep(g: GestureEngine, t: number, fromY: number, toY: number, frames: number, x = 700) {
  const events: ReturnType<GestureEngine['update']>['events'] = [];
  // settle the fingertip at the start position first (discarding the jump from its rest pose)
  for (let i = 0; i < 6; i++) {
    g.update(hands(600, { indexTip: { x, y: fromY } }), t, stage, midis, 0);
    t += 33;
  }
  for (let i = 0; i <= frames; i++) {
    const y = fromY + ((toY - fromY) * i) / frames;
    events.push(...g.update(hands(600, { indexTip: { x, y } }), t, stage, midis, 0).events);
    t += 33;
  }
  return { events, t };
}

describe('instrument creation & release', () => {
  it('needs both hands spread beyond the threshold, held briefly (hysteresis)', () => {
    const g = new GestureEngine();
    expect(g.update(hands(60), 0, stage, midis, 0).active).toBe(false);
    g.update(hands(600), 33, stage, midis, 0);
    expect(g.active).toBe(false); // not held long enough yet
    const out = g.update(hands(600), 300, stage, midis, 0);
    expect(out.active).toBe(true);
    expect(out.events.some((e) => e.type === 'create')).toBe(true);
    expect(out.layout?.strings).toHaveLength(8);
  });
  it('does not create from one hand and releases when hands disappear', () => {
    const g = new GestureEngine();
    expect(g.update([hands(600)[0]], 0, stage, midis, 0).active).toBe(false);
    activate(g, 100);
    expect(g.active).toBe(true);
    const out = g.update([], 1000, stage, midis, 0);
    expect(out.active).toBe(false);
    expect(out.events.some((e) => e.type === 'release')).toBe(true);
  });
  it('releases when hands come together; stays active between release and create thresholds', () => {
    const g = new GestureEngine();
    const t = activate(g);
    g.update(hands(180), t, stage, midis, 0); // 0.18 < create 0.22 but > release 0.12
    expect(g.active).toBe(true);
    g.update(hands(90), t + 33, stage, midis, 0);
    expect(g.active).toBe(false);
  });
});

describe('plucking', () => {
  it('fires one pluck per string crossed during a fast strum, in order', () => {
    const g = new GestureEngine();
    const t = activate(g);
    const L = computeLayout({ x: 200, y: 300 }, { x: 800, y: 300 }, stage, midis);
    const top = L.strings[0].p0.y - 40;
    const bottom = L.strings[7].p0.y + 40;
    const { events } = sweep(g, t, top, bottom, 6);
    const plucks = events.filter((e) => e.type === 'pluck');
    expect(plucks.map((e) => (e as { string: number }).string)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(plucks.every((e) => (e as { intensity: number }).intensity > 0)).toBe(true);
  });
  it('ignores slow drifting through a string (velocity threshold)', () => {
    const g = new GestureEngine();
    const t = activate(g);
    const L = computeLayout({ x: 200, y: 300 }, { x: 800, y: 300 }, stage, midis);
    const { events } = sweep(g, t, L.strings[0].p0.y - 20, L.strings[0].p0.y + 20, 120);
    expect(events.filter((e) => e.type === 'pluck')).toHaveLength(0);
  });
  it('ignores tiny jitter around a string (hysteresis / min travel)', () => {
    const g = new GestureEngine();
    let t = activate(g);
    const y0 = computeLayout({ x: 200, y: 300 }, { x: 800, y: 300 }, stage, midis).strings[3].p0.y;
    let n = 0;
    for (let i = 0; i < 6; i++) {
      g.update(hands(600, { indexTip: { x: 650, y: y0 } }), t, stage, midis, 0);
      t += 33;
    }
    for (let i = 0; i < 60; i++) {
      const jitter = i % 2 ? 0.8 : -0.8;
      n += g.update(hands(600, { indexTip: { x: 650, y: y0 + jitter } }), t, stage, midis, 0).events.filter((e) => e.type === 'pluck').length;
      t += 33;
    }
    expect(n).toBeLessThanOrEqual(0);
  });
  it('re-arms only after moving away and respects the cooldown', () => {
    const g = new GestureEngine();
    const t = activate(g);
    const y = computeLayout({ x: 200, y: 300 }, { x: 800, y: 300 }, stage, midis).strings[3].p0.y;
    const a = sweep(g, t, y - 30, y + 3, 1); // crosses fast, ends 3px past the string (not re-armed)
    expect(a.events.filter((e) => e.type === 'pluck')).toHaveLength(1);
    const b = sweep(g, a.t, y + 3, y - 3, 1); // wiggle back across within the rearm distance
    expect(b.events.filter((e) => e.type === 'pluck')).toHaveLength(0);
    const c = sweep(g, b.t, y - 30, y + 30, 1); // clear move away then fast crossing
    expect(c.events.filter((e) => e.type === 'pluck').length).toBeGreaterThanOrEqual(1);
  });
  it('cooldown blocks retrigger faster than cooldownMs', () => {
    const g = new GestureEngine({ ...configFromSensitivity(0.5, null), cooldownMs: 500 });
    const t = activate(g);
    const y = computeLayout({ x: 200, y: 300 }, { x: 800, y: 300 }, stage, midis).strings[3].p0.y;
    let total = 0;
    let tt = t;
    for (let i = 0; i < 4; i++) {
      total += sweep(g, tt, y - 40, y + 40, 1, 700).events.filter((e) => e.type === 'pluck' && e.string === 3).length;
      tt += 66;
    }
    expect(total).toBe(1);
  });
  it('never plucks from a stale (dropped-out) hand', () => {
    const g = new GestureEngine();
    let t = activate(g);
    const y = computeLayout({ x: 200, y: 300 }, { x: 800, y: 300 }, stage, midis).strings[3].p0.y;
    g.update(hands(600, { indexTip: { x: 700, y: y - 40 } }), t, stage, midis, 0);
    t += 33;
    const out = g.update(hands(600, { indexTip: { x: 700, y: y + 40 }, staleRight: true }), t, stage, midis, 0);
    expect(out.events.filter((e) => e.type === 'pluck')).toHaveLength(0);
  });
  it('ignores crossings outside the string span', () => {
    const g = new GestureEngine();
    const t = activate(g);
    const y = computeLayout({ x: 200, y: 300 }, { x: 800, y: 300 }, stage, midis).strings[3].p0.y;
    const { events } = sweep(g, t, y - 40, y + 40, 1, 150); // left of the left palm
    expect(events.filter((e) => e.type === 'pluck')).toHaveLength(0);
  });
  it('higher gesture sensitivity lowers the speed threshold; calibration overrides', () => {
    expect(configFromSensitivity(1, null).speedThreshold).toBeLessThan(configFromSensitivity(0, null).speedThreshold);
    expect(configFromSensitivity(0.5, 0.2).speedThreshold).toBe(0.2);
  });
  it('calibration derives a threshold from observed plucks', () => {
    const g = new GestureEngine();
    g.startCalibration();
    const t = activate(g);
    const y = computeLayout({ x: 200, y: 300 }, { x: 800, y: 300 }, stage, midis).strings[3].p0.y;
    let tt = t;
    for (let i = 0; i < 5; i++) { tt = sweep(g, tt, y - 40 - i * 2, y + 40, 2).t + 400; }
    const v = g.finishCalibration();
    expect(v).not.toBeNull();
    expect(v!).toBeGreaterThanOrEqual(0.1);
    expect(v!).toBeLessThanOrEqual(0.9);
  });
});

describe('pointer (mouse/touch) plucking', () => {
  it('plucks when the pointer sweeps across strings, not when it jumps from far away after a pause', () => {
    const g = new GestureEngine();
    const L = computeLayout({ x: 160, y: 300 }, { x: 840, y: 300 }, stage, midis);
    const y = L.strings[2].p0.y;
    g.pointer('p1', { x: 500, y: y - 30 }, 0, stage, L);
    const ev = g.pointer('p1', { x: 500, y: y + 30 }, 40, stage, L);
    expect(ev.filter((e) => e.type === 'pluck')).toHaveLength(1);
    g.pointer('p2', { x: 500, y: y - 30 }, 0, stage, L);
    expect(g.pointer('p2', { x: 500, y: y + 30 }, 1000, stage, L)).toHaveLength(0);
  });
});

describe('bending', () => {
  it('pinching near a string grabs it, reports bend, and releases with a snap', () => {
    const g = new GestureEngine();
    let t = activate(g);
    const L = computeLayout({ x: 200, y: 300 }, { x: 800, y: 300 }, stage, midis);
    const y = L.strings[3].p0.y;
    const pinchAt = (yy: number) => {
      const hs = hands(600, { indexTip: { x: 650, y: yy }, pinchTips: true });
      return g.update(hs, (t += 33), stage, midis, 0).events;
    };
    expect(pinchAt(y).some((e) => e.type === 'pluck' && e.string === 3)).toBe(true);
    const mid = pinchAt(y + 45);
    expect(mid.some((e) => e.type === 'bend' && e.string === 3 && e.semitones > 0)).toBe(true);
    const out = g.update(hands(600, { indexTip: { x: 650, y: y + 45 } }), (t += 33), stage, midis, 0).events;
    expect(out.some((e) => e.type === 'bendEnd')).toBe(true);
    expect(out.some((e) => e.type === 'pluck')).toBe(true);
  });
});
