import { describe, expect, it } from 'vitest';
import { coverFit, stageToVideo, videoToStage } from '../src/tracking/transforms';
import { OneEuroFilter } from '../src/tracking/oneEuro';
import { HandAssociator } from '../src/tracking/handAssociator';

const stage = { w: 1000, h: 500 };

describe('landmark coordinate transforms', () => {
  it('maps corners for same-aspect video', () => {
    expect(videoToStage({ x: 0, y: 0 }, 1000, 500, stage, false)).toEqual({ x: 0, y: 0 });
    const p = videoToStage({ x: 1, y: 1 }, 1000, 500, stage, false);
    expect(p.x).toBeCloseTo(1000);
    expect(p.y).toBeCloseTo(500);
  });
  it('mirrors horizontally only', () => {
    const p = videoToStage({ x: 0.25, y: 0.4 }, 1000, 500, stage, true);
    expect(p.x).toBeCloseTo(750);
    expect(p.y).toBeCloseTo(200);
  });
  it('uses cover-fit cropping for a 4:3 video in a wide stage', () => {
    const f = coverFit(640, 480, stage);
    expect(f.scale).toBeCloseTo(1000 / 640);
    expect(f.offY).toBeLessThan(0);
    const c = videoToStage({ x: 0.5, y: 0.5 }, 640, 480, stage, false);
    expect(c.x).toBeCloseTo(500);
    expect(c.y).toBeCloseTo(250);
  });
  it('round-trips through the inverse', () => {
    for (const mirror of [true, false]) {
      const p = { x: 0.3, y: 0.7 };
      const back = stageToVideo(videoToStage(p, 640, 480, stage, mirror), 640, 480, stage, mirror);
      expect(back.x).toBeCloseTo(p.x);
      expect(back.y).toBeCloseTo(p.y);
    }
  });
});

describe('One Euro filter', () => {
  it('reduces jitter on a stationary signal', () => {
    const f = new OneEuroFilter(1, 0, 1);
    let t = 0;
    const raw: number[] = [], out: number[] = [];
    for (let i = 0; i < 120; i++) {
      t += 1 / 30;
      const x = 0.5 + (i % 2 ? 0.01 : -0.01);
      raw.push(x);
      out.push(f.filter(x, t));
    }
    const spread = (a: number[]) => Math.max(...a.slice(30)) - Math.min(...a.slice(30));
    expect(spread(out)).toBeLessThan(spread(raw) / 2);
  });
  it('follows fast movement with little lag', () => {
    const f = new OneEuroFilter(1, 30, 1);
    let t = 0, y = 0;
    for (let i = 0; i < 30; i++) { t += 1 / 30; y = f.filter(i / 30, t); }
    expect(Math.abs(y - 29 / 30)).toBeLessThan(0.15);
  });
});

const hand = (x: number, y: number) => Array.from({ length: 21 }, (_, i) => ({ x: x + (i % 5) * 0.01, y: y + Math.floor(i / 5) * 0.01 }));

describe('hand association (identity continuity, dropout handling)', () => {
  it('keeps ids stable even if the hands swap array order', () => {
    const a = new HandAssociator();
    const r1 = a.update([hand(0.2, 0.5), hand(0.8, 0.5)], 0);
    const r2 = a.update([hand(0.81, 0.5), hand(0.21, 0.5)], 33);
    const idLeft1 = r1.find((h) => h.landmarks[0].x < 0.5)!.id;
    const idLeft2 = r2.find((h) => h.landmarks[0].x < 0.5)!.id;
    expect(idLeft2).toBe(idLeft1);
  });
  it('holds a lost hand as stale, then drops it', () => {
    const a = new HandAssociator(300);
    a.update([hand(0.2, 0.5), hand(0.8, 0.5)], 0);
    const mid = a.update([hand(0.2, 0.5)], 100);
    expect(mid).toHaveLength(2);
    expect(mid.filter((h) => h.stale)).toHaveLength(1);
    const late = a.update([hand(0.2, 0.5)], 500);
    expect(late).toHaveLength(1);
    expect(late[0].stale).toBe(false);
  });
  it('limits to two hands and ignores incomplete detections', () => {
    const a = new HandAssociator();
    expect(a.update([hand(0.1, 0.5), hand(0.5, 0.5), hand(0.9, 0.5)], 0).length).toBeLessThanOrEqual(2);
    expect(a.update([[{ x: 0, y: 0 }]], 40).filter((h) => !h.stale)).toHaveLength(0);
  });
});
