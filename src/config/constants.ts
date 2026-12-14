import type { InstrumentId, MoodId, PlayMode, ScaleId, Settings, StringCount } from '../types';

export const STRING_COUNTS: StringCount[] = [4, 6, 8, 12];

export const PLAY_MODES: { id: PlayMode; label: string; blurb: string }[] = [
  { id: 'strings', label: 'Strings', blurb: 'Classic plucked strings between your palms' },
  { id: 'sway', label: 'Sway / Wave', blurb: 'A kinetic ribbon driven by sway, drag and touch' },
];

export interface MoodSpec {
  label: string;
  /** base scale this mood voices chords/drones in */
  scale: ScaleId;
  /** root MIDI note the ribbon drone/voicing centers on */
  root: number;
  /** filter brightness bias (0 dark .. 1 bright) applied on top of sway */
  warmth: number;
  /** ribbon glow hue (degrees) */
  hue: number;
}

export const MOODS: Record<MoodId, MoodSpec> = {
  calm: { label: 'Calm', scale: 'pentatonic', root: 60, warmth: 0.35, hue: 190 },
  bright: { label: 'Bright', scale: 'major', root: 64, warmth: 0.75, hue: 48 },
  dark: { label: 'Dark', scale: 'minor', root: 57, warmth: 0.25, hue: 265 },
  exotic: { label: 'Exotic', scale: 'blues', root: 62, warmth: 0.55, hue: 320 },
};
export const MOOD_IDS = Object.keys(MOODS) as MoodId[];

export const SCALES: Record<ScaleId, { label: string; intervals: number[] }> = {
  chromatic: { label: 'Chromatic', intervals: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
  major: { label: 'Major', intervals: [0, 2, 4, 5, 7, 9, 11] },
  minor: { label: 'Minor', intervals: [0, 2, 3, 5, 7, 8, 10] },
  pentatonic: { label: 'Pentatonic', intervals: [0, 2, 4, 7, 9] },
  blues: { label: 'Blues', intervals: [0, 3, 5, 6, 7, 10] },
};

export interface PresetSpec {
  label: string;
  blurb: string;
  kind: 'ks' | 'synth';
  /** Karplus-Strong excitation: 'noise' | 'soft' (low-passed noise) */
  excitation: 'noise' | 'soft';
  pickPosition: number;
  /** base loop gain; the Decay control scales around this */
  loopGain: number;
  /** base brightness of the string loop (0 dark .. 1 bright) */
  loopBrightness: number;
  /** body resonance */
  bodyFreq: number;
  bodyGain: number;
  /** post filter cutoff at brightness=0.5 */
  cutoff: number;
  drive: number;
  /** synth voices */
  wave?: OscillatorType;
  attack?: number;
  release?: number;
}

export const PRESETS: Record<InstrumentId, PresetSpec> = {
  acoustic: { label: 'Acoustic Guitar', blurb: 'Warm steel-string pluck', kind: 'ks', excitation: 'noise', pickPosition: 0.16, loopGain: 0.9965, loopBrightness: 0.55, bodyFreq: 220, bodyGain: 4, cutoff: 5200, drive: 0 },
  electric: { label: 'Electric Guitar', blurb: 'Bright, driven and sustained', kind: 'ks', excitation: 'noise', pickPosition: 0.12, loopGain: 0.9985, loopBrightness: 0.8, bodyFreq: 900, bodyGain: 3, cutoff: 6800, drive: 0.55 },
  harp: { label: 'Soft Harp', blurb: 'Gentle, airy and round', kind: 'ks', excitation: 'soft', pickPosition: 0.32, loopGain: 0.9975, loopBrightness: 0.3, bodyFreq: 400, bodyGain: 2, cutoff: 4200, drive: 0 },
  classical: { label: 'Classical Guitar', blurb: 'Nylon-string warmth', kind: 'ks', excitation: 'soft', pickPosition: 0.2, loopGain: 0.995, loopBrightness: 0.28, bodyFreq: 180, bodyGain: 5, cutoff: 3200, drive: 0 },
  ambient: { label: 'Ambient Synth', blurb: 'Slow-blooming detuned pad', kind: 'synth', excitation: 'soft', pickPosition: 0.2, loopGain: 0.99, loopBrightness: 0.5, bodyFreq: 300, bodyGain: 0, cutoff: 2600, drive: 0, wave: 'sawtooth', attack: 0.08, release: 2.2 },
  digital: { label: 'Digital Pluck', blurb: 'Crisp, bell-like electronic pluck', kind: 'synth', excitation: 'soft', pickPosition: 0.2, loopGain: 0.99, loopBrightness: 0.5, bodyFreq: 300, bodyGain: 0, cutoff: 7000, drive: 0, wave: 'square', attack: 0.003, release: 0.5 },
};

export const INSTRUMENT_IDS = Object.keys(PRESETS) as InstrumentId[];

export const DEFAULT_SETTINGS: Settings = {
  mode: 'strings',
  swaySensitivity: 0.5,
  waveSensitivity: 0.5,
  swayMood: 'calm',
  instrument: 'acoustic',
  volume: 0.75,
  stringVolume: 0.9,
  muted: false,
  tuningCents: 0,
  octave: 0,
  scale: 'pentatonic',
  reverb: 0.3,
  echo: 0,
  decay: 0.6,
  brightness: 0.55,
  sustain: 0.5,
  stringCount: 8,
  trackingSensitivity: 0.5,
  gestureSensitivity: 0.5,
  calibratedSpeed: null,
  mirror: true,
  showLandmarks: true,
  showPreview: true,
  visualEffects: true,
  quality: 'high',
  cameraId: '',
};

/** Keyboard fallback: key -> string index. A..K per the brief, extended for 12 strings. */
export const KEY_ORDER = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', ';', "'", '\\'];

export const SETTINGS_KEY = 'airstrings.settings.v1';
export const TUTORIAL_KEY = 'airstrings.tutorialSeen.v1';

export const MODEL_FILE = 'models/hand_landmarker.task';
/** Fallback used only if the bundled model file is missing. Downloads the (public) model, never uploads frames. */
export const MODEL_FALLBACK_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
