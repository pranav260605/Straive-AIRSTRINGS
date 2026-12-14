import { describe, expect, it } from 'vitest';
import { chordForDegree, DEFAULT_KEY, degreeMidi, keyForMode, MINOR_KEY, ZONE_COUNT } from '../src/synth/music';
import { assignRoles, levelFromY, PinchDetector, pinchRatio, PITCH_REGION_END, PITCH_REGION_START, zoneFromX, type StageHand } from '../src/synth/handMapping';
import { DEFAULT_PRESET, nextPreset, PRESETS, presetById, voiceZone } from '../src/synth/presets';
import type { Pt } from '../src/types';

const pc = (m: number) => ((m % 12) + 12) % 12;
const C_PENTATONIC = new Set([0, 2, 4, 7, 9]); // the guitar's default scale from C
const C_MAJOR_SET = new Set([0, 2, 4, 5, 7, 9, 11]);

describe('shared key', () => {
  it('C major and A minor hold the same seven pitch classes (so the guitar always fits either)', () => {
    const major = new Set(Array.from({ length: 7 }, (_, d) => pc(degreeMidi(DEFAULT_KEY, d))));
    const minor = new Set(Array.from({ length: 7 }, (_, d) => pc(degreeMidi(MINOR_KEY, d))));
    expect(major).toEqual(C_MAJOR_SET);
    expect(minor).toEqual(C_MAJOR_SET);
    for (const n of C_PENTATONIC) expect(major.has(n) && minor.has(n)).toBe(true);
  });
  it('keyForMode maps the two modes', () => {
    expect(keyForMode('major')).toBe(DEFAULT_KEY);
    expect(keyForMode('minor')).toBe(MINOR_KEY);
  });
});

describe('chords and voicings never leave the key', () => {
  it('every zone, every preset, both modes: all sounding notes are in the shared scale', () => {
    for (const mode of ['major', 'minor'] as const) {
      for (const preset of PRESETS) {
        for (let z = 0; z < ZONE_COUNT; z++) {
          const { notes } = voiceZone(preset, keyForMode(mode), z);
          expect(notes.length).toBeGreaterThan(0);
          for (const n of notes) expect(C_MAJOR_SET.has(pc(n)), `${preset.id} z${z} ${mode} note ${n}`).toBe(true);
        }
      }
    }
  });
  it('diminished triads become an open sus4 (all notes in key), never a dissonant dim chord', () => {
    const vii = chordForDegree(DEFAULT_KEY, 6);
    expect(vii.quality).toBe('sus');
    expect(vii.name).toBe('Bsus4');
    expect(vii.notes.map(pc)).toEqual([11, 4, 11]);
    expect(chordForDegree(DEFAULT_KEY, 0).name).toBe('C');
    expect(chordForDegree(DEFAULT_KEY, 1).name).toBe('Dm');
    expect(chordForDegree(DEFAULT_KEY, 4).name).toBe('G');
    expect(chordForDegree(MINOR_KEY, 0).name).toBe('Am');
  });
  it('bass plays one low root, lead plays one scale note, pad/piano play three-note chords', () => {
    for (let z = 0; z < ZONE_COUNT; z++) {
      expect(voiceZone(presetById('bass'), DEFAULT_KEY, z).notes).toHaveLength(1);
      expect(voiceZone(presetById('bass'), DEFAULT_KEY, z).notes[0]).toBeLessThan(48);
      expect(voiceZone(presetById('lead'), DEFAULT_KEY, z).notes).toHaveLength(1);
      expect(voiceZone(presetById('pad'), DEFAULT_KEY, z).notes.length).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('presets', () => {
  it('has the five required presets with Warm Ambient Pad as the default', () => {
    expect(PRESETS.map((p) => p.label)).toEqual(['Warm Ambient Pad', 'Dreamy Electric Piano', 'Deep Synth Bass', 'Cinematic Atmosphere', 'Soft Electronic Lead']);
    expect(DEFAULT_PRESET).toBe('pad');
  });
  it('cycles through all five and wraps', () => {
    let id = DEFAULT_PRESET;
    const seen = [id];
    for (let i = 0; i < 5; i++) seen.push((id = nextPreset(id)));
    expect(new Set(seen.slice(0, 5)).size).toBe(5);
    expect(seen[5]).toBe(DEFAULT_PRESET);
  });
  it('every preset has gentle, click-safe envelopes and bounded loudness', () => {
    for (const p of PRESETS) {
      expect(p.env.attack).toBeGreaterThan(0.005);
      expect(p.env.release).toBeGreaterThan(0.2);
      expect(p.env.sustain).toBeGreaterThan(0);
      expect(p.env.sustain).toBeLessThanOrEqual(1);
      const voices = p.voicing === 'root' || p.voicing === 'lead' ? 1 : 3;
      const total = p.layers.reduce((s, l) => s + l.gain, 0) * p.gain * voices;
      expect(total).toBeLessThan(0.6);
    }
  });
});

describe('hand roles and zones', () => {
  const hand = (x: number, y = 0.5): StageHand => ({ x, y, landmarks: [] });
  it('two hands: leftmost on screen plays notes, rightmost is expression', () => {
    const r = assignRoles([hand(0.8), hand(0.2)]);
    expect(r.pitch?.x).toBe(0.2);
    expect(r.expression?.x).toBe(0.8);
  });
  it('one hand is classified by which half it is in', () => {
    expect(assignRoles([hand(0.2)]).pitch).not.toBeNull();
    expect(assignRoles([hand(0.2)]).expression).toBeNull();
    expect(assignRoles([hand(0.8)]).expression).not.toBeNull();
    expect(assignRoles([hand(0.8)]).pitch).toBeNull();
    expect(assignRoles([])).toEqual({ pitch: null, expression: null });
  });
  it('maps the pitch region onto 7 ordered zones and clamps outside it', () => {
    expect(zoneFromX(0, null)).toBe(0);
    expect(zoneFromX(PITCH_REGION_END + 0.2, null)).toBe(ZONE_COUNT - 1);
    let last = -1;
    for (let x = PITCH_REGION_START; x < PITCH_REGION_END; x += 0.005) {
      const z = zoneFromX(x, null);
      expect(z).toBeGreaterThanOrEqual(last);
      last = z;
    }
    expect(last).toBe(ZONE_COUNT - 1);
  });
  it('hysteresis: a hand jittering on a zone border does not flip chords', () => {
    const span = (PITCH_REGION_END - PITCH_REGION_START) / ZONE_COUNT;
    const border = PITCH_REGION_START + 3 * span; // between zone 2 and 3
    let z: number = zoneFromX(border - 0.001, null);
    expect(z).toBe(2);
    let flips = 0;
    for (let i = 0; i < 40; i++) {
      const next = zoneFromX(border + (i % 2 ? 0.004 : -0.004), z);
      if (next !== z) flips++;
      z = next;
    }
    expect(flips).toBe(0);
    // but a deliberate move clearly into the next zone does change it
    expect(zoneFromX(border + span * 0.6, 2)).toBe(3);
  });
  it('higher hand = louder, lower = softer, clamped 0..1', () => {
    expect(levelFromY(0)).toBe(1);
    expect(levelFromY(1)).toBe(0);
    expect(levelFromY(0.3)).toBeGreaterThan(levelFromY(0.7));
  });
});

describe('pinch', () => {
  const hand = (pinchDist: number): Pt[] => {
    const l: Pt[] = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
    l[0] = { x: 0.5, y: 0.8 };
    l[9] = { x: 0.5, y: 0.5 }; // hand size 0.3
    l[4] = { x: 0.5, y: 0.3 };
    l[8] = { x: 0.5 + pinchDist, y: 0.3 };
    return l;
  };
  it('open hand reads as a large ratio, pinched hand a small one', () => {
    expect(pinchRatio(hand(0.25), 1)).toBeGreaterThan(0.6);
    expect(pinchRatio(hand(0.02), 1)).toBeLessThan(0.15);
    expect(pinchRatio([], 1)).toBe(1);
  });
  it('fires once on closing, not repeatedly while held, and re-arms only after opening', () => {
    const d = new PinchDetector();
    expect(d.update(0.9)).toBe(false);
    expect(d.update(0.2)).toBe(true);
    expect(d.update(0.15)).toBe(false);
    expect(d.update(0.35)).toBe(false); // between thresholds: still held
    expect(d.update(0.2)).toBe(false);
    expect(d.update(0.8)).toBe(false); // opened
    expect(d.update(0.2)).toBe(true);
  });
});
