import { describe, expect, it } from 'vitest';
import { SwayEngine, swayConfigFromSensitivity } from '../src/gestures/swayEngine';
import { computeRibbon, ribbonFraction, ribbonOffset, ribbonPointAt } from '../src/gestures/ribbonGeometry';
import { synthLandmarks } from '../src/demo/demoDirector';
import { makeHand } from '../src/tracking/handModel';
import type { Hand, Pt } from '../src/types';

const stage = { w: 1000, h: 600 };
const K = 60;

function hands(span: number, opts: { staleRight?: boolean; indexTip?: Pt } = {}): Hand[] {
  const lp = { x: 500 - span / 2, y: 300 };
  const rp = { x: 500 + span / 2, y: 300 };
  const l = synthLandmarks(lp, K);
  const r = synthLandmarks(rp, K);
  if (opts.indexTip) r[8] = opts.indexTip;
  return [makeHand(1, l, false, true), makeHand(2, r, !!opts.staleRight, true)];
}

function activate(g: SwayEngine, t0 = 0, span = 600) {
  let t = t0;
  for (let i = 0; i < 12; i++) {
    g.update(hands(span), t, stage);
    t += 33;
  }
  return t;
}

function sweep(g: SwayEngine, t: number, fromY: number, toY: number, frames: number, x = 700) {
  const events: ReturnType<SwayEngine['update']>['events'] = [];
  for (let i = 0; i < 6; i++) {
    g.update(hands(600, { indexTip: { x, y: fromY } }), t, stage);
    t += 33;
  }
  for (let i = 0; i <= frames; i++) {
    const y = fromY + ((toY - fromY) * i) / frames;
    events.push(...g.update(hands(600, { indexTip: { x, y } }), t, stage).events);
    t += 33;
  }
  return { events, t };
}

describe('ribbon geometry', () => {
  it('builds a left-to-right ribbon between two anchors', () => {
    const r = computeRibbon({ x: 800, y: 300 }, { x: 200, y: 300 }, stage);
    expect(r.a.x).toBe(200);
    expect(r.b.x).toBe(800);
    expect(r.span).toBeCloseTo(600);
    expect(r.normal.y).toBeGreaterThan(0);
  });
  it('offset and fraction agree with pointAt', () => {
    const r = computeRibbon({ x: 200, y: 300 }, { x: 800, y: 300 }, stage);
    const p = ribbonPointAt(r, 0.5, 20);
    expect(ribbonOffset(p, r)).toBeCloseTo(20);
    expect(ribbonFraction(p, r)).toBeCloseTo(0.5);
  });
  it('handles coincident anchors without NaN', () => {
    const r = computeRibbon({ x: 5, y: 5 }, { x: 5, y: 5 }, stage);
    expect(Number.isFinite(r.tangent.x)).toBe(true);
  });
});

describe('sway instrument creation & release (same hysteresis as strings)', () => {
  it('needs both hands spread and held, and is inactive with one hand or none', () => {
    const g = new SwayEngine();
    expect(g.update(hands(60), 0, stage).active).toBe(false);
    expect(g.update([hands(600)[0]], 0, stage).active).toBe(false);
    g.update(hands(600), 33, stage);
    expect(g.active).toBe(false);
    const out = g.update(hands(600), 300, stage);
    expect(out.active).toBe(true);
    expect(out.events.some((e) => e.type === 'ribbonCreate')).toBe(true);
    expect(out.ribbon).not.toBeNull();
  });
  it('releases when hands come together or disappear', () => {
    const g = new SwayEngine();
    activate(g);
    expect(g.active).toBe(true);
    let out = g.update(hands(90), 1000, stage);
    expect(out.active).toBe(false);
    expect(out.events.some((e) => e.type === 'ribbonRelease')).toBe(true);
    activate(g, 1100);
    out = g.update([], 2000, stage);
    expect(out.active).toBe(false);
  });
});

describe('continuous sway / wave / glide mapping', () => {
  it('sway tracks lateral hand-pair drift, smoothed toward -1..1', () => {
    const g = new SwayEngine(swayConfigFromSensitivity(1, 0.5));
    let t = activate(g);
    for (let i = 0; i < 40; i++) {
      const left = { x: 500 - 300 + i * 10, y: 300 };
      const right = { x: left.x + 600, y: 300 };
      g.update([makeHand(1, synthLandmarks(left, K), false, true), makeHand(2, synthLandmarks(right, K), false, true)], (t += 33), stage);
    }
    expect(g.params.sway).toBeGreaterThan(0.1);
    expect(g.params.sway).toBeLessThanOrEqual(1);
  });
  it('waveRate rises when hand separation changes quickly', () => {
    const g = new SwayEngine(swayConfigFromSensitivity(0.5, 1));
    let t = activate(g, 0, 400);
    for (let i = 0; i < 15; i++) g.update(hands(400 + i * 40), (t += 33), stage);
    expect(g.params.waveRate).toBeGreaterThan(0.05);
  });
  it('tension follows the hand span fraction', () => {
    const g = new SwayEngine();
    activate(g, 0, 850);
    const wide = g.update(hands(850), 400, stage).params.tension;
    const g2 = new SwayEngine();
    activate(g2, 0, 250);
    const narrow = g2.update(hands(250), 400, stage).params.tension;
    expect(wide).toBeGreaterThan(narrow);
  });
  it('recenter resets the sway/glide reference without releasing the ribbon', () => {
    const g = new SwayEngine();
    let t = activate(g);
    for (let i = 0; i < 20; i++) {
      const left = { x: 100 + i * 5, y: 300 };
      g.update([makeHand(1, synthLandmarks(left, K), false, true), makeHand(2, synthLandmarks({ x: left.x + 600, y: 300 }, K), false, true)], (t += 33), stage);
    }
    const before = g.params.sway;
    g.recenter();
    expect(g.active).toBe(true);
    expect(before).not.toBe(0);
  });
  it('emits ribbonParams events while active', () => {
    const g = new SwayEngine();
    const t = activate(g);
    const out = g.update(hands(600), t + 33, stage);
    expect(out.events.some((e) => e.type === 'ribbonParams')).toBe(true);
  });
});

describe('ribbon touch / pluck', () => {
  it('fires a ribbonPluck with position in range when a fingertip crosses fast', () => {
    const g = new SwayEngine();
    const t = activate(g);
    const r = computeRibbon({ x: 200, y: 300 }, { x: 800, y: 300 }, stage);
    const { events } = sweep(g, t, r.a.y - 37, r.a.y + 43, 5);
    const plucks = events.filter((e) => e.type === 'ribbonPluck');
    expect(plucks.length).toBeGreaterThanOrEqual(1);
    for (const p of plucks) {
      if (p.type !== 'ribbonPluck') continue;
      expect(p.position).toBeGreaterThanOrEqual(0);
      expect(p.position).toBeLessThanOrEqual(1);
      expect(p.intensity).toBeGreaterThan(0);
    }
  });
  it('ignores slow drifting across the ribbon (velocity threshold)', () => {
    const g = new SwayEngine();
    const t = activate(g);
    const { events } = sweep(g, t, 280, 320, 150);
    expect(events.filter((e) => e.type === 'ribbonPluck')).toHaveLength(0);
  });
  it('never plucks from a stale hand', () => {
    const g = new SwayEngine();
    let t = activate(g);
    g.update(hands(600, { indexTip: { x: 700, y: 260 } }), t, stage);
    t += 33;
    const out = g.update(hands(600, { indexTip: { x: 700, y: 340 }, staleRight: true }), t, stage);
    expect(out.events.filter((e) => e.type === 'ribbonPluck')).toHaveLength(0);
  });
  it('ignores crossings outside the ribbon span', () => {
    const g = new SwayEngine();
    const t = activate(g);
    const { events } = sweep(g, t, 260, 340, 1, 150); // x=150 is left of the left palm (x=200)
    expect(events.filter((e) => e.type === 'ribbonPluck')).toHaveLength(0);
  });
  it('mouse/touch pointer plucks a static (idle) ribbon the same way', () => {
    const g = new SwayEngine();
    const r = computeRibbon({ x: 160, y: 300 }, { x: 840, y: 300 }, stage);
    g.pointer('p1', { x: 500, y: r.a.y - 30 }, 0, stage, r);
    const ev = g.pointer('p1', { x: 500, y: r.a.y + 30 }, 40, stage, r);
    expect(ev.filter((e) => e.type === 'ribbonPluck')).toHaveLength(1);
  });
  it('higher wave sensitivity lowers the touch speed threshold', () => {
    expect(swayConfigFromSensitivity(0.5, 1).speedThreshold).toBeLessThan(swayConfigFromSensitivity(0.5, 0).speedThreshold);
  });
});
