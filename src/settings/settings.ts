import { DEFAULT_SETTINGS, INSTRUMENT_IDS, MOOD_IDS, SCALES, SETTINGS_KEY, STRING_COUNTS } from '../config/constants';
import type { InstrumentId, MoodId, PlayMode, Quality, ScaleId, Settings, StringCount } from '../types';

const num = (v: unknown, lo: number, hi: number, fb: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fb);
const bool = (v: unknown, fb: boolean) => (typeof v === 'boolean' ? v : fb);

/** Validates untrusted (stored) data into a complete, in-range Settings object. */
export function sanitizeSettings(raw: unknown): Settings {
  const d = DEFAULT_SETTINGS;
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const instrument = INSTRUMENT_IDS.includes(r.instrument as InstrumentId) ? (r.instrument as InstrumentId) : d.instrument;
  const scale = (r.scale as string) in SCALES ? (r.scale as ScaleId) : d.scale;
  const quality = (['high', 'balanced', 'low'] as Quality[]).includes(r.quality as Quality) ? (r.quality as Quality) : d.quality;
  const stringCount = STRING_COUNTS.includes(r.stringCount as StringCount) ? (r.stringCount as StringCount) : d.stringCount;
  const mode = (['strings', 'sway'] as PlayMode[]).includes(r.mode as PlayMode) ? (r.mode as PlayMode) : d.mode;
  const swayMood = MOOD_IDS.includes(r.swayMood as MoodId) ? (r.swayMood as MoodId) : d.swayMood;
  return {
    mode,
    swaySensitivity: num(r.swaySensitivity, 0, 1, d.swaySensitivity),
    waveSensitivity: num(r.waveSensitivity, 0, 1, d.waveSensitivity),
    swayMood,
    instrument,
    volume: num(r.volume, 0, 1, d.volume),
    stringVolume: num(r.stringVolume, 0, 1, d.stringVolume),
    muted: bool(r.muted, d.muted),
    tuningCents: Math.round(num(r.tuningCents, -100, 100, d.tuningCents)),
    octave: Math.round(num(r.octave, -2, 2, d.octave)),
    scale,
    reverb: num(r.reverb, 0, 1, d.reverb),
    echo: num(r.echo, 0, 1, d.echo),
    decay: num(r.decay, 0, 1, d.decay),
    brightness: num(r.brightness, 0, 1, d.brightness),
    sustain: num(r.sustain, 0, 1, d.sustain),
    stringCount,
    trackingSensitivity: num(r.trackingSensitivity, 0, 1, d.trackingSensitivity),
    gestureSensitivity: num(r.gestureSensitivity, 0, 1, d.gestureSensitivity),
    calibratedSpeed: r.calibratedSpeed === null || r.calibratedSpeed === undefined ? null : num(r.calibratedSpeed, 0.08, 1.5, 0.35),
    mirror: bool(r.mirror, d.mirror),
    showLandmarks: bool(r.showLandmarks, d.showLandmarks),
    showPreview: bool(r.showPreview, d.showPreview),
    visualEffects: bool(r.visualEffects, d.visualEffects),
    quality,
    cameraId: typeof r.cameraId === 'string' ? r.cameraId.slice(0, 256) : d.cameraId,
  };
}

export function loadSettings(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): Settings {
  try {
    const text = storage?.getItem(SETTINGS_KEY);
    return sanitizeSettings(text ? JSON.parse(text) : null);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/** Only non-sensitive preferences are stored. No camera frames, landmarks or biometrics ever touch storage. */
export function saveSettings(s: Settings, storage: Pick<Storage, 'setItem'> | undefined = safeStorage()): boolean {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(s));
    return !!storage;
  } catch {
    return false;
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : undefined;
  } catch {
    return undefined;
  }
}
