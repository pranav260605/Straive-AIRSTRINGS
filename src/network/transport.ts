/**
 * Shared musical transport: BPM, a short count-in, and a performance clock, kept in sync between
 * the two players by agreeing on one absolute start time (`performance.now()`-style ms) rather
 * than exchanging "go now" messages whose one-way network delay would desync the two sides.
 */
export interface TransportState {
  bpm: number;
  /** ms (performance.now()-style clock) the performance should start playing at; null = not scheduled */
  startAt: number | null;
  running: boolean;
}

export const DEFAULT_BPM = 104;
export const MIN_BPM = 60;
export const MAX_BPM = 160;
export const COUNT_IN_BEATS = 4;

export function clampBpm(bpm: number): number {
  return Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)));
}

export function beatMs(bpm: number): number {
  return 60000 / clampBpm(bpm);
}

/** The absolute time (same clock as `now`) a count-in started `now` should finish at and playing begin. */
export function countInEndAt(now: number, bpm: number, beats = COUNT_IN_BEATS): number {
  return now + beatMs(bpm) * beats;
}

/** Which count-in beat (1-indexed, 0 before it starts, > beats once finished) `now` falls in. */
export function countInBeatNumber(now: number, startAt: number, bpm: number, beats = COUNT_IN_BEATS): number {
  if (now < startAt) return 0;
  const elapsedBeats = Math.floor((now - startAt) / beatMs(bpm)) + 1;
  return Math.min(elapsedBeats, beats + 1);
}

export function msUntilStart(now: number, startAt: number): number {
  return Math.max(0, startAt - now);
}

export function elapsedSincePerformanceStart(now: number, startAt: number): number {
  return Math.max(0, now - startAt);
}

export function formatTimer(ms: number): string {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function metronomeTickTimes(startAt: number, bpm: number, durationMs: number): number[] {
  const step = beatMs(bpm);
  const out: number[] = [];
  for (let t = startAt; t <= startAt + durationMs; t += step) out.push(t);
  return out;
}
