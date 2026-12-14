import { describe, expect, it, vi } from 'vitest';
import { DEMO_DURATION, DEMO_STEPS, DemoDirector, buildFingerPath } from '../src/demo/demoDirector';
import { GestureEngine } from '../src/gestures/gestureEngine';
import { stringMidis } from '../src/audio/notes';

const stage = { w: 1200, h: 700 };

describe('demo mode', () => {
  it('hands are flagged as simulated and follow the scripted timeline', () => {
    const cue = vi.fn();
    const d = new DemoDirector(cue);
    d.restart();
    expect(d.hands(stage, 8)).toEqual([]);
    d.advance(2000);
    const hs = d.hands(stage, 8);
    expect(hs).toHaveLength(2);
    expect(hs.every((h) => h.simulated)).toBe(true);
    expect(d.stepIndex).toBe(0);
    d.advance(DEMO_DURATION);
    expect(d.finished).toBe(true);
    expect(d.stepIndex).toBe(DEMO_STEPS.length - 1);
    expect(cue).toHaveBeenCalledWith({ instrument: 'ambient' });
  });
  it('pause freezes time; restart resets', () => {
    const d = new DemoDirector(() => undefined);
    d.restart();
    d.advance(5000);
    d.paused = true;
    d.advance(5000);
    expect(d.time).toBe(5000);
    d.restart();
    expect(d.time).toBe(0);
    expect(d.paused).toBe(false);
  });
  it('finger path is monotonic in time for every string count', () => {
    for (const n of [4, 6, 8, 12]) {
      const p = buildFingerPath(n);
      for (let i = 1; i < p.length; i++) expect(p[i].t).toBeGreaterThan(p[i - 1].t);
    }
  });
  it('the real gesture engine creates the instrument and plucks from demo hands, with no sound before creation', () => {
    const d = new DemoDirector(() => undefined);
    const g = new GestureEngine();
    const midis = stringMidis(8, 'pentatonic');
    d.restart();
    let plucks = 0, plucksBeforeCreate = 0, created = false, t = 0;
    for (let ms = 0; ms < DEMO_DURATION; ms += 33) {
      d.advance(33);
      t += 33;
      const out = g.update(d.hands(stage, 8), t, stage, midis, 0);
      if (out.events.some((e) => e.type === 'create')) created = true;
      const p = out.events.filter((e) => e.type === 'pluck').length;
      plucks += p;
      if (!created) plucksBeforeCreate += p;
    }
    expect(created).toBe(true);
    expect(plucksBeforeCreate).toBe(0);
    expect(plucks).toBeGreaterThan(60);
  });
});
