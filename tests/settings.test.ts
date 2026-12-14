import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, SETTINGS_KEY } from '../src/config/constants';
import { loadSettings, saveSettings, sanitizeSettings } from '../src/settings/settings';

class MemStore {
  d = new Map<string, string>();
  getItem(k: string) { return this.d.get(k) ?? null; }
  setItem(k: string, v: string) { this.d.set(k, v); }
}

describe('settings persistence', () => {
  let store: MemStore;
  beforeEach(() => { store = new MemStore(); });
  it('returns defaults when nothing is stored', () => {
    expect(loadSettings(store)).toEqual(DEFAULT_SETTINGS);
  });
  it('round-trips', () => {
    const s = { ...DEFAULT_SETTINGS, instrument: 'harp' as const, volume: 0.3, stringCount: 12 as const, scale: 'blues' as const };
    expect(saveSettings(s, store)).toBe(true);
    expect(loadSettings(store)).toEqual(s);
  });
  it('sanitises corrupt or malicious stored data', () => {
    store.setItem(SETTINGS_KEY, JSON.stringify({ instrument: 'nope', volume: 99, stringCount: 5, scale: 'x', cameraId: 7, octave: 40 }));
    const s = loadSettings(store);
    expect(s.instrument).toBe(DEFAULT_SETTINGS.instrument);
    expect(s.volume).toBe(1);
    expect(s.stringCount).toBe(8);
    expect(s.octave).toBe(2);
    expect(s.cameraId).toBe('');
    store.setItem(SETTINGS_KEY, '{not json');
    expect(loadSettings(store)).toEqual(DEFAULT_SETTINGS);
  });
  it('stores only preferences — no video, landmarks or biometrics', () => {
    saveSettings(DEFAULT_SETTINGS, store);
    const raw = store.getItem(SETTINGS_KEY)!;
    expect(Object.keys(JSON.parse(raw)).sort()).toEqual(Object.keys(DEFAULT_SETTINGS).sort());
    expect(raw).not.toMatch(/imageData|base64|"frame|"video"/i);
    expect(Object.keys(sanitizeSettings({})).sort()).toEqual(Object.keys(DEFAULT_SETTINGS).sort());
  });
  it('survives unavailable storage', () => {
    expect(loadSettings(undefined)).toBeTruthy();
    expect(saveSettings(DEFAULT_SETTINGS, { setItem() { throw new Error('quota'); } })).toBe(false);
  });
});
