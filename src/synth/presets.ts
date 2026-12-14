import { chordForDegree, degreeMidi, type Chord, type MusicKey } from './music';

export type PresetId = 'pad' | 'epiano' | 'bass' | 'cinema' | 'lead';

export interface Layer {
  type: OscillatorType;
  /** frequency ratio to the note */
  ratio: number;
  /** cents */
  detune: number;
  gain: number;
}

export interface SynthPreset {
  id: PresetId;
  label: string;
  blurb: string;
  /** how a zone's chord is turned into sounding notes */
  voicing: 'chord' | 'root' | 'lead' | 'open';
  /** semitone shift of the whole voicing */
  shift: number;
  layers: Layer[];
  env: { attack: number; decay: number; sustain: number; release: number };
  /** lowpass cutoff range (Hz): expression (right hand height) sweeps base → max */
  filter: { base: number; max: number; q: number };
  /** effect sends 0..1 */
  reverb: number;
  delay: number;
  delayTime: number;
  /** portamento time for mono voicings (s) */
  glide: number;
  /** vibrato, cents peak, rate Hz — null for none */
  vibrato: { rate: number; depth: number } | null;
  /** loudness compensation per voice */
  gain: number;
  hue: number;
}

export const PRESETS: SynthPreset[] = [
  {
    id: 'pad',
    label: 'Warm Ambient Pad',
    blurb: 'Slow, wide, glowing chords',
    voicing: 'chord',
    shift: 0,
    layers: [
      { type: 'sawtooth', ratio: 1, detune: -8, gain: 0.34 },
      { type: 'sawtooth', ratio: 1, detune: 8, gain: 0.34 },
      { type: 'triangle', ratio: 0.5, detune: 0, gain: 0.32 },
    ],
    env: { attack: 0.9, decay: 1.2, sustain: 0.8, release: 1.8 },
    filter: { base: 380, max: 2600, q: 0.6 },
    reverb: 0.5,
    delay: 0.18,
    delayTime: 0.42,
    glide: 0,
    vibrato: null,
    gain: 0.1,
    hue: 262,
  },
  {
    id: 'epiano',
    label: 'Dreamy Electric Piano',
    blurb: 'Soft bell-like keys',
    voicing: 'chord',
    shift: 12,
    layers: [
      { type: 'sine', ratio: 1, detune: 0, gain: 0.62 },
      { type: 'sine', ratio: 2, detune: 3, gain: 0.2 },
      { type: 'triangle', ratio: 4, detune: -4, gain: 0.06 },
    ],
    env: { attack: 0.012, decay: 1.6, sustain: 0.38, release: 1.1 },
    filter: { base: 900, max: 5200, q: 0.4 },
    reverb: 0.42,
    delay: 0.28,
    delayTime: 0.375,
    glide: 0,
    vibrato: null,
    gain: 0.16,
    hue: 190,
  },
  {
    id: 'bass',
    label: 'Deep Synth Bass',
    blurb: 'Round low root notes',
    voicing: 'root',
    shift: -12,
    layers: [
      { type: 'sawtooth', ratio: 1, detune: 0, gain: 0.5 },
      { type: 'square', ratio: 0.5, detune: 0, gain: 0.35 },
      { type: 'sine', ratio: 0.5, detune: 0, gain: 0.5 },
    ],
    env: { attack: 0.03, decay: 0.3, sustain: 0.85, release: 0.4 },
    filter: { base: 140, max: 700, q: 1.4 },
    reverb: 0.08,
    delay: 0,
    delayTime: 0.3,
    glide: 0.07,
    vibrato: null,
    gain: 0.3,
    hue: 215,
  },
  {
    id: 'cinema',
    label: 'Cinematic Atmosphere',
    blurb: 'Huge, slow, open fifths',
    voicing: 'open',
    shift: 0,
    layers: [
      { type: 'sawtooth', ratio: 1, detune: -12, gain: 0.26 },
      { type: 'sawtooth', ratio: 1, detune: 12, gain: 0.26 },
      { type: 'sine', ratio: 2, detune: 0, gain: 0.24 },
      { type: 'triangle', ratio: 0.5, detune: 0, gain: 0.3 },
    ],
    env: { attack: 2.0, decay: 1.5, sustain: 0.85, release: 3.0 },
    filter: { base: 260, max: 3200, q: 0.8 },
    reverb: 0.78,
    delay: 0.32,
    delayTime: 0.6,
    glide: 0,
    vibrato: { rate: 0.35, depth: 6 },
    gain: 0.085,
    hue: 300,
  },
  {
    id: 'lead',
    label: 'Soft Electronic Lead',
    blurb: 'Singing single notes',
    voicing: 'lead',
    shift: 12,
    layers: [
      { type: 'triangle', ratio: 1, detune: 0, gain: 0.55 },
      { type: 'square', ratio: 1, detune: 6, gain: 0.14 },
      { type: 'sine', ratio: 2, detune: 0, gain: 0.12 },
    ],
    env: { attack: 0.06, decay: 0.4, sustain: 0.75, release: 0.5 },
    filter: { base: 700, max: 3800, q: 0.7 },
    reverb: 0.34,
    delay: 0.34,
    delayTime: 0.33,
    glide: 0.09,
    vibrato: { rate: 5.2, depth: 14 },
    gain: 0.22,
    hue: 172,
  },
];

export const DEFAULT_PRESET: PresetId = 'pad';
export const presetById = (id: PresetId): SynthPreset => PRESETS.find((p) => p.id === id) ?? PRESETS[0];
export const nextPreset = (id: PresetId): PresetId => PRESETS[(PRESETS.findIndex((p) => p.id === id) + 1) % PRESETS.length].id;

/**
 * Turns a zone (scale degree) into the MIDI notes a preset should sound. Voicings are open
 * (root, fifth, then the third an octave up) so held chords stay clear instead of muddy.
 */
export function voiceZone(preset: SynthPreset, key: MusicKey, zone: number): { notes: number[]; chord: Chord } {
  const chord = chordForDegree(key, zone);
  const [root, a, b] = chord.notes;
  // triad: a = third, b = fifth.  sus: a = fourth, b = octave
  const fifth = chord.quality === 'sus' ? a : b;
  const third = chord.quality === 'sus' ? b : a;
  let notes: number[];
  switch (preset.voicing) {
    case 'root':
      notes = [root];
      break;
    case 'lead':
      notes = [degreeMidi(key, zone)];
      break;
    case 'open':
      notes = [root, fifth, root + 12];
      break;
    default:
      notes = [root, fifth, third + 12];
  }
  return { notes: notes.map((n) => n + preset.shift), chord };
}
