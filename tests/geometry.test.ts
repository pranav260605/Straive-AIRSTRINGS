import { describe, expect, it } from 'vitest';
import { computeLayout, defaultAnchors, pointAt, signedOffset } from '../src/gestures/stringGeometry';

const stage = { w: 1000, h: 600 };
const midis = [60, 62, 64, 67, 69, 72, 74, 76];

describe('string geometry', () => {
  it('creates one string per pitch between the palms', () => {
    const L = computeLayout({ x: 200, y: 300 }, { x: 800, y: 300 }, stage, midis);
    expect(L.strings).toHaveLength(8);
    expect(L.span).toBeCloseTo(600);
    expect(L.strings[0].p0.x).toBeCloseTo(200);
    expect(L.strings[0].p1.x).toBeCloseTo(800);
    expect(L.strings[0].note).toBe('C4');
    expect(L.strings[7].note).toBe('E5');
  });
  it('orders anchors left-to-right regardless of input order', () => {
    const a = computeLayout({ x: 800, y: 300 }, { x: 200, y: 300 }, stage, midis);
    expect(a.a.x).toBe(200);
    expect(a.normal.y).toBeGreaterThan(0);
  });
  it('stacks strings symmetrically around the palm line, string 0 on top', () => {
    const L = computeLayout({ x: 200, y: 300 }, { x: 800, y: 300 }, stage, midis);
    expect(L.strings[0].p0.y).toBeLessThan(L.strings[7].p0.y);
    expect((L.strings[0].p0.y + L.strings[7].p0.y) / 2).toBeCloseTo(300);
  });
  it('stretches with hand span and recomputes on movement', () => {
    const narrow = computeLayout({ x: 400, y: 300 }, { x: 600, y: 300 }, stage, midis);
    const wide = computeLayout({ x: 100, y: 300 }, { x: 900, y: 300 }, stage, midis);
    expect(wide.height).toBeGreaterThan(narrow.height);
    const moved = computeLayout({ x: 100, y: 100 }, { x: 900, y: 500 }, stage, midis);
    expect(moved.strings[0].p0.y).not.toBeCloseTo(wide.strings[0].p0.y);
  });
  it('supports 4/6/8/12 strings and tuning offsets frequency', () => {
    for (const n of [4, 6, 8, 12]) expect(computeLayout({ x: 0, y: 0 }, { x: 500, y: 0 }, stage, Array(n).fill(60)).strings).toHaveLength(n);
    const a = computeLayout({ x: 0, y: 0 }, { x: 500, y: 0 }, stage, [69], 0).strings[0].freq;
    const b = computeLayout({ x: 0, y: 0 }, { x: 500, y: 0 }, stage, [69], 100).strings[0].freq;
    expect(b / a).toBeCloseTo(Math.pow(2, 1 / 12), 5);
  });
  it('handles coincident anchors without NaN', () => {
    const L = computeLayout({ x: 5, y: 5 }, { x: 5, y: 5 }, stage, midis);
    expect(Number.isFinite(L.strings[3].p0.x)).toBe(true);
  });
  it('pointAt and signedOffset agree', () => {
    const L = computeLayout({ x: 200, y: 300 }, { x: 800, y: 300 }, stage, midis);
    const p = pointAt(L, 3, 0.5);
    expect(signedOffset(p, L.strings[3], L.normal)).toBeCloseTo(0);
    expect(signedOffset(pointAt(L, 3.5, 0.5), L.strings[3], L.normal)).toBeGreaterThan(0);
  });
  it('default anchors sit inside the stage', () => {
    const [a, b] = defaultAnchors(stage);
    expect(a.x).toBeGreaterThan(0);
    expect(b.x).toBeLessThan(stage.w);
  });
});
