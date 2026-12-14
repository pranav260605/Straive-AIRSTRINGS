import { describe, expect, it } from 'vitest';
import { midiToFreq, midiToName, scaleNote, stringMidis } from '../src/audio/notes';

describe('note mapping', () => {
  it('names notes', () => {
    expect(midiToName(60)).toBe('C4');
    expect(midiToName(61)).toBe('C#4');
    expect(midiToName(69)).toBe('A4');
    expect(midiToName(48)).toBe('C3');
  });
  it('computes frequencies', () => {
    expect(midiToFreq(69)).toBeCloseTo(440, 6);
    expect(midiToFreq(81)).toBeCloseTo(880, 6);
    expect(midiToFreq(60)).toBeCloseTo(261.6256, 3);
    expect(midiToFreq(69, 100)).toBeCloseTo(midiToFreq(70), 6);
  });
  it('maps pentatonic strings from C4', () => {
    expect(stringMidis(8, 'pentatonic').map(midiToName)).toEqual(['C4', 'D4', 'E4', 'G4', 'A4', 'C5', 'D5', 'E5']);
  });
  it('maps major, minor, blues and chromatic', () => {
    expect(stringMidis(8, 'major').map(midiToName)).toEqual(['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5']);
    expect(stringMidis(4, 'minor').map(midiToName)).toEqual(['C4', 'D4', 'D#4', 'F4']);
    expect(stringMidis(7, 'blues').map(midiToName)).toEqual(['C4', 'D#4', 'F4', 'F#4', 'G4', 'A#4', 'C5']);
    expect(stringMidis(12, 'chromatic')[11]).toBe(71);
  });
  it('applies octave offset', () => {
    expect(scaleNote(0, 'major', 1)).toBe(72);
    expect(scaleNote(0, 'major', -2)).toBe(36);
  });
});
