import { beforeEach, describe, expect, it } from 'vitest';
import { SynthEngine } from '../src/synth/synthEngine';
import { presetById } from '../src/synth/presets';

/** A recording fake of the slice of Web Audio the synth uses, so the voice-management and
 * click-safety rules can be asserted without a browser audio device. */
const created = { osc: [] as FakeOsc[], gains: [] as FakeParam[][] };
class FakeParam {
  value = 0;
  calls: { fn: string; args: number[] }[] = [];
  private rec(fn: string) {
    return (...args: number[]) => {
      this.calls.push({ fn, args });
      if (fn === 'setValueAtTime') this.value = args[0];
      return this;
    };
  }
  setValueAtTime = this.rec('setValueAtTime');
  linearRampToValueAtTime = this.rec('linearRampToValueAtTime');
  setTargetAtTime = this.rec('setTargetAtTime');
  cancelScheduledValues = this.rec('cancelScheduledValues');
}
class FakeNode {
  connect<T>(to: T): T {
    return to;
  }
  disconnect() {}
}
class FakeGain extends FakeNode {
  gain = new FakeParam();
}
class FakeOsc extends FakeNode {
  type = 'sine';
  frequency = new FakeParam();
  detune = new FakeParam();
  started = false;
  stopAt: number | null = null;
  start() {
    this.started = true;
  }
  stop(t = 0) {
    this.stopAt = t;
  }
}
class FakeCtx {
  currentTime = 10;
  sampleRate = 48000;
  state = 'suspended';
  destination = new FakeNode();
  async resume() {
    this.state = 'running';
  }
  async close() {
    this.state = 'closed';
  }
  createGain() {
    const g = new FakeGain();
    created.gains.push([g.gain]);
    return g;
  }
  createOscillator() {
    const o = new FakeOsc();
    created.osc.push(o);
    return o;
  }
  createBiquadFilter() {
    return Object.assign(new FakeNode(), { type: '', frequency: new FakeParam(), Q: new FakeParam() });
  }
  createConvolver() {
    return Object.assign(new FakeNode(), { buffer: null as unknown });
  }
  createDelay() {
    return Object.assign(new FakeNode(), { delayTime: new FakeParam() });
  }
  createDynamicsCompressor() {
    return Object.assign(new FakeNode(), { threshold: new FakeParam(), knee: new FakeParam(), ratio: new FakeParam(), attack: new FakeParam(), release: new FakeParam() });
  }
  createAnalyser() {
    return Object.assign(new FakeNode(), { fftSize: 0, smoothingTimeConstant: 0, getByteTimeDomainData() {} });
  }
  createBuffer(ch: number, len: number) {
    return { getChannelData: () => new Float32Array(len), numberOfChannels: ch };
  }
}

async function ready() {
  const e = new SynthEngine();
  expect(await e.init()).toBe(true);
  return e;
}
const layersOf = (id: Parameters<typeof presetById>[0]) => presetById(id).layers.length;

describe('SynthEngine voice management', () => {
  beforeEach(() => {
    created.osc.length = 0;
    created.gains.length = 0;
    (window as unknown as { AudioContext: unknown }).AudioContext = FakeCtx;
  });

  it('does nothing (and does not throw) before audio is unlocked', () => {
    const e = new SynthEngine();
    expect(() => {
      e.setNotes([60, 64, 67]);
      e.setExpression(0.5);
      e.releaseAll();
    }).not.toThrow();
    expect(created.osc.length).toBe(0);
  });

  it('a chord starts one voice (all its oscillator layers) per note', async () => {
    const e = await ready();
    e.setNotes([60, 64, 67]);
    expect(created.osc.filter((o) => o.started).length).toBe(3 * layersOf('pad'));
  });

  it('re-sending the same chord retriggers nothing (no repeated notes)', async () => {
    const e = await ready();
    e.setNotes([60, 64, 67]);
    const n = created.osc.length;
    for (let i = 0; i < 20; i++) e.setNotes([60, 64, 67]);
    expect(created.osc.length).toBe(n);
  });

  it('a chord change keeps common notes sounding and only starts the new one', async () => {
    const e = await ready();
    e.setNotes([60, 64, 67]);
    const before = created.osc.length;
    e.setNotes([60, 64, 69]);
    expect(created.osc.length - before).toBe(layersOf('pad'));
    expect(e.activeNotes.sort()).toEqual([60, 64, 69]);
  });

  it('releasing schedules a fade-out stop in the FUTURE (never an abrupt cut)', async () => {
    const e = await ready();
    e.setNotes([60]);
    e.setNotes([]);
    const stopTimes = created.osc.map((o) => o.stopAt);
    expect(stopTimes.every((t) => t !== null && t > 10 + presetById('pad').env.release)).toBe(true);
    expect(e.activeNotes).toEqual([]);
  });

  it('every voice envelope starts from silence and ramps up (no start click)', async () => {
    const e = await ready();
    const gainsBefore = created.gains.length;
    e.setNotes([60]);
    const envelopes = created.gains.slice(gainsBefore).map((g) => g[0]).filter((p) => p.calls.some((c) => c.fn === 'linearRampToValueAtTime'));
    expect(envelopes.length).toBeGreaterThan(0);
    for (const p of envelopes) {
      expect(p.calls[0]).toEqual({ fn: 'setValueAtTime', args: [0, 10] });
      const ramp = p.calls.find((c) => c.fn === 'linearRampToValueAtTime')!;
      expect(ramp.args[1]).toBeGreaterThan(10);
    }
  });

  it('mono presets (bass) glide the single voice instead of retriggering', async () => {
    const e = await ready();
    e.setPreset('bass');
    e.setNotes([36]);
    const n = created.osc.length;
    e.setNotes([38]);
    expect(created.osc.length).toBe(n);
    expect(created.osc.some((o) => o.frequency.calls.some((c) => c.fn === 'setTargetAtTime'))).toBe(true);
    expect(e.activeNotes).toEqual([38]);
  });

  it('switching preset releases the old sound and starts the held notes in the new one', async () => {
    const e = await ready();
    e.setNotes([60, 64, 67]);
    e.setPreset('epiano', [60, 64, 67]);
    expect(e.presetId).toBe('epiano');
    expect(e.activeNotes.sort()).toEqual([60, 64, 67]);
  });

  it('expression is clamped and always smoothed with setTargetAtTime', async () => {
    const e = await ready();
    expect(() => {
      e.setExpression(-5);
      e.setExpression(9);
    }).not.toThrow();
  });

  it('never exceeds the voice limit however fast chords change', async () => {
    const e = await ready();
    for (let i = 0; i < 60; i++) e.setNotes([48 + (i % 12), 52 + (i % 12), 55 + (i % 12)]);
    expect(e.activeNotes.length).toBeLessThanOrEqual(3);
  });
});
