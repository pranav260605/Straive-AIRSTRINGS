import type { Pt, RibbonLayout, StageSize } from '../types';
import { mul, sub } from '../utils/math';

/** Builds the single ribbon spanning two anchor points (palm centres), left→right ordered. */
export function computeRibbon(anchorA: Pt, anchorB: Pt, _stage: StageSize): RibbonLayout {
  const [a, b] = anchorA.x <= anchorB.x ? [anchorA, anchorB] : [anchorB, anchorA];
  const d = sub(b, a);
  const span = Math.hypot(d.x, d.y);
  const tangent = span > 1e-6 ? mul(d, 1 / span) : { x: 1, y: 0 };
  let normal: Pt = { x: -tangent.y, y: tangent.x };
  if (normal.y < 0) normal = mul(normal, -1);
  return { a, b, span, normal, tangent };
}

/** Signed perpendicular distance from p to the ribbon's centreline. */
export function ribbonOffset(p: Pt, r: RibbonLayout): number {
  return (p.x - r.a.x) * r.normal.x + (p.y - r.a.y) * r.normal.y;
}

/** Fraction (0..1 inside the span) of p's projection along the ribbon. */
export function ribbonFraction(p: Pt, r: RibbonLayout): number {
  const d = sub(r.b, r.a);
  const len2 = d.x * d.x + d.y * d.y;
  if (len2 < 1e-9) return 0;
  return ((p.x - r.a.x) * d.x + (p.y - r.a.y) * d.y) / len2;
}

export function ribbonPointAt(r: RibbonLayout, frac: number, offset = 0): Pt {
  return {
    x: r.a.x + (r.b.x - r.a.x) * frac + r.normal.x * offset,
    y: r.a.y + (r.b.y - r.a.y) * frac + r.normal.y * offset,
  };
}
