import { computeLayout, pointAt } from '../gestures/stringGeometry';
import { makeHand } from '../tracking/handModel';
import type { Hand, InstrumentId, Pt, StageSize } from '../types';
import { clamp, lerp, smoothstep } from '../utils/math';

export const DEMO_DURATION = 60000;

export const DEMO_STEPS = [
  { label: 'Instrument initialization', detail: 'Two simulated hands appear. Nothing plays yet.', start: 0 },
  { label: 'String creation', detail: 'The hands spread apart and glowing strings appear between the palms.', start: 5000 },
  { label: 'String stretching', detail: 'Moving the hands farther apart or closer changes the string span.', start: 12000 },
  { label: 'String plucking', detail: 'A fingertip crosses the strings quickly — each crossing sounds a note.', start: 22000 },
  { label: 'Musical note generation', detail: 'Single plucks build a melody on the pentatonic scale.', start: 34000 },
  { label: 'Instrument switching', detail: 'Soft Harp → Electric Guitar → Digital Pluck.', start: 44000 },
  { label: 'Final performance', detail: 'Ambient Synth with a flowing arpeggio.', start: 52000 },
] as const;

export interface DemoCue {
  instrument: InstrumentId;
}
const CUES: { t: number; cue: DemoCue }[] = [
  { t: 0, cue: { instrument: 'acoustic' } },
  { t: 44000, cue: { instrument: 'harp' } },
  { t: 47000, cue: { instrument: 'electric' } },
  { t: 50000, cue: { instrument: 'digital' } },
  { t: 52000, cue: { instrument: 'ambient' } },
];

interface Key {
  t: number;
  u: number;
  reach: number;
}

function interp(kf: [number, number][], t: number): number {
  if (t <= kf[0][0]) return kf[0][1];
  for (let i = 1; i < kf.length; i++) {
    if (t <= kf[i][0]) return lerp(kf[i - 1][1], kf[i][1], smoothstep((t - kf[i - 1][0]) / (kf[i][0] - kf[i - 1][0])));
  }
  return kf[kf.length - 1][1];
}

/** span of the two palms as a fraction of stage width, over time (seconds) */
const SPAN: [number, number][] = [
  [0, 0.1], [5, 0.1], [9, 0.55], [12, 0.55], [15, 0.78], [18, 0.4], [21, 0.62], [34, 0.6], [44, 0.58], [52, 0.6], [60, 0.72],
];

export function buildFingerPath(n: number): Key[] {
  const keys: Key[] = [];
  const strum = (t0: number, down: boolean) => {
    const u0 = down ? -0.8 : n - 0.2;
    const u1 = down ? n - 0.2 : -0.8;
    const d = 0.28 + 0.025 * n;
    keys.push({ t: t0, u: u0, reach: 0 }, { t: t0 + 0.1, u: u0, reach: 1 }, { t: t0 + 0.1 + d, u: u1, reach: 1 }, { t: t0 + 0.2 + d, u: u1, reach: 0 });
  };
  const single = (t0: number, k: number) => {
    keys.push({ t: t0, u: k - 0.5, reach: 0 }, { t: t0 + 0.06, u: k - 0.5, reach: 1 }, { t: t0 + 0.15, u: k + 0.5, reach: 1 }, { t: t0 + 0.21, u: k + 0.5, reach: 0 });
  };
  [22.5, 25.5].forEach((t) => strum(t, true));
  [24, 26.7].forEach((t) => strum(t, false));
  const m1 = [0, 2, 4, 2, 5, 4, 2, 1, 3];
  m1.forEach((k, i) => single(28 + i * 0.7, k % n));
  const m2 = [4, 5, 4, 2, 1, 2, 4, 2, 5, 6, 5, 4, 2, 1, 0, 1, 2, 4, 5, 4, 2, 0];
  m2.forEach((k, i) => single(34.2 + i * 0.45, k % n));
  const m3 = [2, 4, 5, 7, 5, 4, 2, 4, 5, 4, 2, 1, 2, 4, 5, 7];
  m3.forEach((k, i) => single(44.3 + i * 0.47, k % n));
  const m4 = [0, 2, 4, 5, 7, 5, 4, 2, 0, 2, 4, 7, 6, 5, 4, 2, 1, 3, 5, 7, 5, 4, 2, 4, 5, 7];
  m4.forEach((k, i) => single(52.2 + i * 0.3, k % n));
  keys.sort((a, b) => a.t - b.t);
  // guard against overlapping strokes: drop keys that go backwards in time
  return keys.filter((k, i) => i === 0 || k.t > keys[i - 1].t);
}

/** Scripted 60 s demonstration: simulated hands whose fingertip motion is fed through the REAL gesture engine. */
export class DemoDirector {
  time = 0;
  paused = false;
  finished = false;
  private cued = new Set<number>();
  private path: Key[] = [];
  private pathN = 0;

  constructor(private onCue: (c: DemoCue) => void) {}

  restart() {
    this.time = 0;
    this.finished = false;
    this.paused = false;
    this.cued.clear();
    this.fireCues();
  }

  advance(dtMs: number) {
    if (this.paused || this.finished) return;
    this.time = Math.min(DEMO_DURATION, this.time + dtMs);
    this.fireCues();
    if (this.time >= DEMO_DURATION) this.finished = true;
  }

  private fireCues() {
    CUES.forEach((c, i) => {
      if (this.time >= c.t && !this.cued.has(i)) {
        this.cued.add(i);
        this.onCue(c.cue);
      }
    });
  }

  get stepIndex(): number {
    let idx = 0;
    DEMO_STEPS.forEach((s, i) => {
      if (this.time >= s.start) idx = i;
    });
    return idx;
  }
  get progress() {
    return this.time / DEMO_DURATION;
  }
  get finale() {
    return this.time >= 52000;
  }

  private finger(t: number, n: number): { u: number; reach: number } {
    if (this.pathN !== n) {
      this.path = buildFingerPath(n);
      this.pathN = n;
    }
    const p = this.path;
    if (!p.length || t <= p[0].t) return { u: -1, reach: 0 };
    if (t >= p[p.length - 1].t) return { u: p[p.length - 1].u, reach: 0 };
    let i = 1;
    while (p[i].t < t) i++;
    const f = (t - p[i - 1].t) / (p[i].t - p[i - 1].t);
    return { u: lerp(p[i - 1].u, p[i].u, f), reach: lerp(p[i - 1].reach, p[i].reach, f) };
  }

  hands(stage: StageSize, n: number): Hand[] {
    const t = this.time / 1000;
    if (t < 1) return [];
    const cx = stage.w / 2;
    const cy = stage.h / 2;
    const span = interp(SPAN, t) * stage.w;
    const bob = Math.sin(t * 0.9) * stage.h * 0.015;
    const tilt = Math.sin(t * 0.55) * stage.h * 0.02;
    const left: Pt = { x: cx - span / 2, y: cy + bob - tilt };
    const right: Pt = { x: cx + span / 2, y: cy + bob + tilt };
    const k = clamp(stage.h * 0.1, 30, 80);
    const layout = computeLayout(left, right, stage, Array.from({ length: n }, (_, i) => 60 + i));
    const { u, reach } = this.finger(t, n);
    const fracIn = clamp(1 - (1.3 * k) / Math.max(1, layout.span), 0.6, 0.93);

    const mk = (id: number, palm: Pt, pluck?: { u: number; reach: number }): Hand =>
      makeHand(id, synthLandmarks(palm, k, pluck ? { layout, u: pluck.u, reach: pluck.reach, fracIn } : undefined), false, true);
    return [mk(101, left), mk(102, right, { u, reach })];
  }
}

/** Synthesises a plausible 21-point hand skeleton around a palm centre (demo only). */
export function synthLandmarks(palm: Pt, k: number, pluck?: { layout: ReturnType<typeof computeLayout>; u: number; reach: number; fracIn: number }): Pt[] {
  const L: Pt[] = new Array(21);
  L[0] = { x: palm.x, y: palm.y + 1.2 * k };
  const dx = [-0.5, -0.17, 0.17, 0.5];
  const heights = [1.7, 1.95, 1.8, 1.4];
  const baseIdx = [5, 9, 13, 17];
  baseIdx.forEach((bi, i) => {
    const base = { x: palm.x + dx[i] * k, y: palm.y - 0.3 * k };
    let tip = { x: base.x + dx[i] * 0.15 * k, y: base.y - heights[i] * k };
    if (i === 0 && pluck) {
      const target = pointAt(pluck.layout, pluck.u, lerp(1, pluck.fracIn, pluck.reach));
      tip = target;
    }
    L[bi] = base;
    for (let j = 1; j <= 3; j++) L[bi + j] = { x: lerp(base.x, tip.x, j / 3), y: lerp(base.y, tip.y, j / 3) };
  });
  const cmc = { x: palm.x + 0.45 * k, y: palm.y + 0.45 * k };
  const thumbTip = { x: palm.x + 1.4 * k, y: palm.y - 0.2 * k };
  L[1] = cmc;
  for (let j = 1; j <= 3; j++) L[1 + j] = { x: lerp(cmc.x, thumbTip.x, j / 3), y: lerp(cmc.y, thumbTip.y, j / 3) };
  return L;
}
