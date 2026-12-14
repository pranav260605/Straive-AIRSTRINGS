import { midiToFreq, midiToName } from '../audio/notes';
import type { Pt, StageSize, StringLayout } from '../types';
import { add, clamp, dist, mul, sub } from '../utils/math';

/** Vertical extent of the string "stack" for a given hand span. */
export function stackHeight(span: number, stage: StageSize): number {
  return clamp(span * 0.55, 60, Math.max(60, stage.h * 0.8));
}

/**
 * Builds the strings between two anchor points (palm centres).
 * The anchors are ordered left→right; strings are stacked along the normal, string 0 on top.
 */
export function computeLayout(anchorA: Pt, anchorB: Pt, stage: StageSize, midis: number[], tuningCents = 0): StringLayout {
  const [a, b] = anchorA.x <= anchorB.x ? [anchorA, anchorB] : [anchorB, anchorA];
  const d = sub(b, a);
  const span = Math.hypot(d.x, d.y);
  const u = span > 1e-6 ? mul(d, 1 / span) : { x: 1, y: 0 };
  let normal: Pt = { x: -u.y, y: u.x };
  if (normal.y < 0) normal = mul(normal, -1);
  const height = stackHeight(span, stage);
  const n = midis.length;
  const strings = midis.map((midi, index) => {
    const off = n > 1 ? (index / (n - 1) - 0.5) * height : 0;
    const shift = mul(normal, off);
    return { index, p0: add(a, shift), p1: add(b, shift), midi, note: midiToName(midi), freq: midiToFreq(midi, tuningCents) };
  });
  return { strings, a, b, span, normal, height };
}

export function defaultAnchors(stage: StageSize): [Pt, Pt] {
  return [
    { x: stage.w * 0.16, y: stage.h * 0.5 },
    { x: stage.w * 0.84, y: stage.h * 0.5 },
  ];
}

/** Point on the layout at string-coordinate `u` (0 = first string, N-1 = last, fractional allowed) and fraction `frac` along the strings. */
export function pointAt(layout: StringLayout, u: number, frac: number): Pt {
  const n = layout.strings.length;
  const off = n > 1 ? (u / (n - 1) - 0.5) * layout.height : 0;
  const along = add(layout.a, mul(sub(layout.b, layout.a), frac));
  return add(along, mul(layout.normal, off));
}

/** Signed perpendicular distance from point p to the line of a string. */
export function signedOffset(p: Pt, string: { p0: Pt; p1: Pt }, normal: Pt): number {
  return (p.x - string.p0.x) * normal.x + (p.y - string.p0.y) * normal.y;
}

/** Fraction (0..1 when inside) of p's projection along a string. */
export function alongFraction(p: Pt, string: { p0: Pt; p1: Pt }): number {
  const d = sub(string.p1, string.p0);
  const len2 = d.x * d.x + d.y * d.y;
  if (len2 < 1e-9) return 0;
  return ((p.x - string.p0.x) * d.x + (p.y - string.p0.y) * d.y) / len2;
}

export const spanFraction = (a: Pt, b: Pt, stage: StageSize) => dist(a, b) / Math.max(1, stage.w);
