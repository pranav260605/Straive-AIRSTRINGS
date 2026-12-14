import { midiToName } from '../audio/notes';

/**
 * Shared musical key for the two-player orchestra.
 *
 * The guitar's default scale is C pentatonic (C D E G A). Those five notes belong to BOTH C major
 * and its relative A natural minor, so either mode keeps every guitar note inside the synth's
 * harmony. That is the whole "they always sound good together" guarantee — it is a property of
 * the notes, not of any rigid backing track.
 */
export type KeyMode = 'major' | 'minor';
export interface MusicKey {
  /** tonic pitch class, 0 = C … 11 = B */
  root: number;
  mode: KeyMode;
}
export const DEFAULT_KEY: MusicKey = { root: 0, mode: 'major' };
/** Relative minor of C major — same seven pitch classes, so it stays compatible with the guitar. */
export const MINOR_KEY: MusicKey = { root: 9, mode: 'minor' };
export const keyForMode = (mode: KeyMode): MusicKey => (mode === 'minor' ? MINOR_KEY : DEFAULT_KEY);

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const PC_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const ROMAN_MAJOR = ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'];
const ROMAN_MINOR = ['i', 'ii°', 'III', 'iv', 'v', 'VI', 'VII'];
export const ZONE_COUNT = 7;

export const keyLabel = (k: MusicKey) => `${PC_NAMES[k.root]} ${k.mode}`;
export const pitchClassName = (midi: number) => PC_NAMES[((Math.round(midi) % 12) + 12) % 12];

/** MIDI note for scale degree `degree` (0-based, may exceed 6 to climb octaves) above `baseMidi` (the tonic octave). */
export function degreeMidi(key: MusicKey, degree: number, baseMidi = 48): number {
  const iv = key.mode === 'major' ? MAJOR : MINOR;
  const oct = Math.floor(degree / 7);
  const d = ((degree % 7) + 7) % 7;
  // tonic sits in the octave starting at baseMidi (C3 by default)
  const tonic = baseMidi + ((key.root - (baseMidi % 12) + 12) % 12);
  return tonic + 12 * oct + iv[d];
}

export type ChordQuality = 'maj' | 'min' | 'dim';
export interface Chord {
  degree: number;
  /** MIDI notes root-first. A triad, or root + fourth + octave for the sus voicing (see chordForDegree). */
  notes: number[];
  quality: ChordQuality | 'sus';
  roman: string;
  name: string;
}

/**
 * Diatonic chord for a zone. A diminished triad is the one place a diatonic scale gets harsh under
 * a pentatonic melody (and its "perfect fifth" would be a note outside the key), so that degree is
 * voiced as an open sus4 — root, fourth, octave. All three are in the key, none clash with the
 * guitar's C-pentatonic notes. Every other degree is its normal diatonic triad.
 */
export function chordForDegree(key: MusicKey, degree: number, baseMidi = 48): Chord {
  const root = degreeMidi(key, degree, baseMidi);
  const third = degreeMidi(key, degree + 2, baseMidi);
  const fifth = degreeMidi(key, degree + 4, baseMidi);
  const t = third - root;
  const f = fifth - root;
  const roman = (key.mode === 'major' ? ROMAN_MAJOR : ROMAN_MINOR)[((degree % 7) + 7) % 7];
  const rootName = pitchClassName(root);
  if (f === 6) return { degree, notes: [root, root + 5, root + 12], quality: 'sus', roman, name: `${rootName}sus4` };
  const quality: ChordQuality = t === 4 ? 'maj' : 'min';
  return { degree, notes: [root, third, fifth], quality, roman, name: `${rootName}${quality === 'min' ? 'm' : ''}` };
}

export const noteLabel = (midi: number) => midiToName(midi);
