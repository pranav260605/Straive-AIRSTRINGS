import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_SETTINGS } from '../config/constants';
import { loadSettings, saveSettings, sanitizeSettings } from '../settings/settings';
import type { Settings } from '../types';

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  useEffect(() => {
    saveSettings(settings);
  }, [settings]);
  const update = useCallback((patch: Partial<Settings>) => setSettings((s) => sanitizeSettings({ ...s, ...patch })), []);
  const reset = useCallback(() => setSettings({ ...DEFAULT_SETTINGS }), []);
  return { settings, update, reset };
}
