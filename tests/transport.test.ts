import { describe, expect, it } from 'vitest';
import {
  beatMs, clampBpm, countInBeatNumber, countInEndAt, COUNT_IN_BEATS, elapsedSincePerformanceStart,
  formatTimer, metronomeTickTimes, msUntilStart,
} from '../src/network/transport';

describe('BPM handling', () => {
  it('clamps to the supported range', () => {
    expect(clampBpm(30)).toBe(60);
    expect(clampBpm(999)).toBe(160);
    expect(clampBpm(104.6)).toBe(105);
  });
  it('converts BPM to a beat duration', () => {
    expect(beatMs(120)).toBeCloseTo(500);
    expect(beatMs(60)).toBeCloseTo(1000);
  });
});

describe('count-in scheduling (shared absolute start time, not a "go now" message)', () => {
  it('schedules the performance to start after COUNT_IN_BEATS beats', () => {
    const now = 1_000_000;
    const startAt = countInEndAt(now, 120);
    expect(startAt - now).toBeCloseTo(beatMs(120) * COUNT_IN_BEATS);
  });
  it('reports the current count-in beat number as time advances, then settles once past it', () => {
    const start = 10_000;
    const bpm = 120; // 500ms/beat
    expect(countInBeatNumber(9_999, start, bpm)).toBe(0);
    expect(countInBeatNumber(10_000, start, bpm)).toBe(1);
    expect(countInBeatNumber(10_499, start, bpm)).toBe(1);
    expect(countInBeatNumber(10_500, start, bpm)).toBe(2);
    expect(countInBeatNumber(11_999, start, bpm)).toBe(4);
    expect(countInBeatNumber(12_200, start, bpm)).toBe(5); // past the count-in -> "PLAY!"
    expect(countInBeatNumber(50_000, start, bpm)).toBe(5); // stays capped, never climbs forever
  });
  it('both players compute the identical countdown from the same shared startAt and bpm', () => {
    const startAt = 20_000;
    const bpm = 100;
    const hostView = countInBeatNumber(21_300, startAt, bpm);
    const guestView = countInBeatNumber(21_300, startAt, bpm); // same inputs = same instant, different machines
    expect(hostView).toBe(guestView);
  });
});

describe('performance timer', () => {
  it('counts down to start, then counts elapsed time up from zero', () => {
    const startAt = 5000;
    expect(msUntilStart(3000, startAt)).toBe(2000);
    expect(msUntilStart(5000, startAt)).toBe(0);
    expect(msUntilStart(6000, startAt)).toBe(0); // never negative
    expect(elapsedSincePerformanceStart(5000, startAt)).toBe(0);
    expect(elapsedSincePerformanceStart(8000, startAt)).toBe(3000);
    expect(elapsedSincePerformanceStart(4000, startAt)).toBe(0); // never negative before start
  });
  it('formats as m:ss', () => {
    expect(formatTimer(0)).toBe('0:00');
    expect(formatTimer(9000)).toBe('0:09');
    expect(formatTimer(65_000)).toBe('1:05');
    expect(formatTimer(3_600_000)).toBe('60:00');
  });
});

describe('metronome ticks', () => {
  it('produces evenly spaced tick times covering the requested duration', () => {
    const ticks = metronomeTickTimes(0, 120, 2000); // 500ms apart
    expect(ticks[0]).toBe(0);
    expect(ticks[1]).toBe(500);
    for (let i = 1; i < ticks.length; i++) expect(ticks[i] - ticks[i - 1]).toBeCloseTo(500);
    expect(ticks[ticks.length - 1]).toBeLessThanOrEqual(2000);
  });
});
