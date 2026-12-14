import type { Pt } from '../types';
import { dist } from '../utils/math';
import { OneEuroFilter } from './oneEuro';

export interface TrackedHand {
  id: number;
  landmarks: Pt[];
  stale: boolean;
}

interface Track {
  id: number;
  fx: OneEuroFilter[];
  fy: OneEuroFilter[];
  last: Pt[];
  lastSeen: number;
}

const PALM_IDS = [0, 5, 9, 13, 17];
const palmOf = (l: Pt[]): Pt => ({
  x: PALM_IDS.reduce((s, i) => s + l[i].x, 0) / PALM_IDS.length,
  y: PALM_IDS.reduce((s, i) => s + l[i].y, 0) / PALM_IDS.length,
});

/**
 * Gives each detected hand a stable id by continuity of the palm position (NOT by screen side or by the
 * Left/Right label, which can flip), smooths the landmarks with One Euro filters and keeps a hand
 * alive (marked stale) through short detection dropouts.
 */
export class HandAssociator {
  private tracks: Track[] = [];
  private nextId = 1;
  constructor(
    public holdMs = 300,
    public maxJump = 0.35,
    public minCutoff = 1.2,
    public beta = 8,
  ) {}

  setSmoothing(minCutoff: number, beta = this.beta) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    for (const t of this.tracks) {
      for (const f of [...t.fx, ...t.fy]) {
        f.minCutoff = minCutoff;
        f.beta = beta;
      }
    }
  }

  reset() {
    this.tracks = [];
  }

  update(detections: Pt[][], tMs: number): TrackedHand[] {
    const dets = detections.filter((d) => d.length >= 21).slice(0, 2);
    const unmatched = new Set(dets.map((_, i) => i));
    const used = new Set<Track>();

    // greedy nearest-palm matching
    const pairs: { t: Track; di: number; d: number }[] = [];
    for (const t of this.tracks) for (let di = 0; di < dets.length; di++) pairs.push({ t, di, d: dist(palmOf(t.last), palmOf(dets[di])) });
    pairs.sort((a, b) => a.d - b.d);
    const assigned = new Map<Track, number>();
    for (const p of pairs) {
      if (p.d > this.maxJump || used.has(p.t) || !unmatched.has(p.di)) continue;
      used.add(p.t);
      unmatched.delete(p.di);
      assigned.set(p.t, p.di);
    }
    for (const di of unmatched) {
      if (this.tracks.length >= 2 && this.tracks.every((t) => assigned.has(t) || tMs - t.lastSeen < this.holdMs)) continue;
      const t: Track = {
        id: this.nextId++,
        fx: Array.from({ length: 21 }, () => new OneEuroFilter(this.minCutoff, this.beta)),
        fy: Array.from({ length: 21 }, () => new OneEuroFilter(this.minCutoff, this.beta)),
        last: dets[di],
        lastSeen: tMs,
      };
      this.tracks.push(t);
      assigned.set(t, di);
    }

    const out: TrackedHand[] = [];
    const keep: Track[] = [];
    for (const t of this.tracks) {
      const di = assigned.get(t);
      if (di !== undefined) {
        const ts = tMs / 1000;
        t.last = dets[di].map((p, i) => ({ x: t.fx[i].filter(p.x, ts), y: t.fy[i].filter(p.y, ts) }));
        t.lastSeen = tMs;
        out.push({ id: t.id, landmarks: t.last, stale: false });
        keep.push(t);
      } else if (tMs - t.lastSeen < this.holdMs) {
        out.push({ id: t.id, landmarks: t.last, stale: true });
        keep.push(t);
      }
    }
    this.tracks = keep;
    return out;
  }
}
