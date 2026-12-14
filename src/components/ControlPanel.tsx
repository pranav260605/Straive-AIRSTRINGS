import { useState } from 'react';
import { INSTRUMENT_IDS, MOODS, MOOD_IDS, PLAY_MODES, PRESETS, SCALES, STRING_COUNTS } from '../config/constants';
import type { Settings } from '../types';
import { Slider } from './Slider';

interface Props {
  settings: Settings;
  update: (p: Partial<Settings>) => void;
  reset: () => void;
  devices: { id: string; label: string }[];
  calibrating: number | null;
  onCalibrate: () => void;
  onRecenterSway: () => void;
}

const TAB_LABEL: Record<Tab, string> = { sound: 'Sound', sway: 'Sway', tracking: 'Tracking', visuals: 'Visuals' };
type Tab = 'sound' | 'sway' | 'tracking' | 'visuals';

export function ControlPanel({ settings: s, update, reset, devices, calibrating, onCalibrate, onRecenterSway }: Props) {
  const [tab, setTab] = useState<Tab>('sound');
  const activeTab = tab === 'sway' && s.mode !== 'sway' ? 'sound' : tab;
  return (
    <aside className="panel" aria-label="Controls">
      <div className="field mode-field">
        <label>Play mode</label>
        <div className="seg" role="radiogroup" aria-label="Play mode">
          {PLAY_MODES.map((m) => (
            <button key={m.id} role="radio" aria-checked={s.mode === m.id} className={s.mode === m.id ? 'on' : ''} title={m.blurb} onClick={() => update({ mode: m.id })}>
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <div className="tabs" role="tablist">
        {(['sound', 'sway', 'tracking', 'visuals'] as Tab[]).filter((t) => t !== 'sway' || s.mode === 'sway').map((t) => (
          <button key={t} role="tab" aria-selected={activeTab === t} className={activeTab === t ? 'on' : ''} onClick={() => setTab(t)}>
            {TAB_LABEL[t]}
          </button>
        ))}
      </div>

      {activeTab === 'sound' && (
        <div className="tabbody">
          <div className="presets" role="radiogroup" aria-label="Instrument">
            {INSTRUMENT_IDS.map((id) => (
              <button key={id} role="radio" aria-checked={s.instrument === id} className={'preset' + (s.instrument === id ? ' on' : '')} onClick={() => update({ instrument: id })} title={PRESETS[id].blurb}>
                {PRESETS[id].label}
              </button>
            ))}
          </div>
          <div className="row2">
            <Slider label="Master volume" value={s.volume} onChange={(v) => update({ volume: v })} />
            <button className={'btn small' + (s.muted ? ' warn' : '')} aria-pressed={s.muted} onClick={() => update({ muted: !s.muted })}>
              {s.muted ? 'Unmute' : 'Mute'}
            </button>
          </div>
          <Slider label="String volume" value={s.stringVolume} onChange={(v) => update({ stringVolume: v })} />
          <div className="grid2">
            <div className="field">
              <label htmlFor="scale">Scale</label>
              <select id="scale" value={s.scale} onChange={(e) => update({ scale: e.target.value as Settings['scale'] })}>
                {Object.entries(SCALES).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="strings">Strings</label>
              <select id="strings" value={s.stringCount} onChange={(e) => update({ stringCount: Number(e.target.value) as Settings['stringCount'] })}>
                {STRING_COUNTS.map((n) => (
                  <option key={n} value={n}>{n} strings</option>
                ))}
              </select>
            </div>
          </div>
          <div className="field">
            <label>Octave</label>
            <div className="seg" role="group" aria-label="Octave">
              {[-2, -1, 0, 1, 2].map((o) => (
                <button key={o} className={s.octave === o ? 'on' : ''} aria-pressed={s.octave === o} onClick={() => update({ octave: o })}>
                  {o > 0 ? `+${o}` : o}
                </button>
              ))}
            </div>
          </div>
          <Slider label="Tuning" value={s.tuningCents} min={-100} max={100} step={1} onChange={(v) => update({ tuningCents: v })} format={(v) => `${v > 0 ? '+' : ''}${v} cents`} />
          <Slider label="Decay" value={s.decay} onChange={(v) => update({ decay: v })} />
          <Slider label="Sustain" value={s.sustain} onChange={(v) => update({ sustain: v })} />
          <Slider label="Brightness" value={s.brightness} onChange={(v) => update({ brightness: v })} />
          <Slider label="Reverb" value={s.reverb} onChange={(v) => update({ reverb: v })} />
          <Slider label="Echo" value={s.echo} onChange={(v) => update({ echo: v })} />
        </div>
      )}

      {activeTab === 'sway' && (
        <div className="tabbody">
          <div className="presets" role="radiogroup" aria-label="Mood">
            {MOOD_IDS.map((id) => (
              <button key={id} role="radio" aria-checked={s.swayMood === id} className={'preset' + (s.swayMood === id ? ' on' : '')} onClick={() => update({ swayMood: id })} title={`${MOODS[id].scale} scale`}>
                {MOODS[id].label}
              </button>
            ))}
          </div>
          <Slider label="Sway sensitivity" value={s.swaySensitivity} onChange={(v) => update({ swaySensitivity: v })} />
          <small className="hint">Higher = smoother, more responsive sway → mood/brightness mapping.</small>
          <Slider label="Wave sensitivity" value={s.waveSensitivity} onChange={(v) => update({ waveSensitivity: v })} />
          <small className="hint">Higher = lighter touches trigger a ribbon pluck.</small>
          <button className="btn small" onClick={onRecenterSway}>Recenter sway / glide</button>
        </div>
      )}

      {activeTab === 'tracking' && (
        <div className="tabbody">
          <div className="field">
            <label htmlFor="cam">Camera</label>
            <select id="cam" value={s.cameraId} onChange={(e) => update({ cameraId: e.target.value })}>
              <option value="">Default camera</option>
              {devices.map((d) => (
                <option key={d.id} value={d.id}>{d.label}</option>
              ))}
            </select>
            <small>Choose before starting the camera (or restart it after changing).</small>
          </div>
          <Slider label="Tracking sensitivity" value={s.trackingSensitivity} onChange={(v) => update({ trackingSensitivity: v })} />
          <small className="hint">Higher = detects hands more eagerly and follows faster; lower = steadier but laggier.</small>
          <Slider label="Gesture sensitivity" value={s.gestureSensitivity} onChange={(v) => update({ gestureSensitivity: v, calibratedSpeed: null })} />
          <small className="hint">
            Higher = lighter flicks trigger notes. {s.calibratedSpeed !== null ? `Calibrated threshold in use (${s.calibratedSpeed.toFixed(2)}).` : ''}
          </small>
          <div className="row2">
            <button className="btn small" onClick={onCalibrate} disabled={calibrating !== null}>
              {calibrating !== null ? `Calibrating… pluck now (${calibrating}s)` : 'Calibrate plucking'}
            </button>
            {s.calibratedSpeed !== null && (
              <button className="btn small ghost" onClick={() => update({ calibratedSpeed: null })}>Clear</button>
            )}
          </div>
          <Toggle label="Mirror camera view" value={s.mirror} onChange={(v) => update({ mirror: v })} />
          <Toggle label="Show camera preview" value={s.showPreview} onChange={(v) => update({ showPreview: v })} />
          <Toggle label="Show hand landmarks" value={s.showLandmarks} onChange={(v) => update({ showLandmarks: v })} />
        </div>
      )}

      {activeTab === 'visuals' && (
        <div className="tabbody">
          <Toggle label="Glow & particle effects" value={s.visualEffects} onChange={(v) => update({ visualEffects: v })} />
          <div className="field">
            <label htmlFor="quality">Performance quality</label>
            <select id="quality" value={s.quality} onChange={(e) => update({ quality: e.target.value as Settings['quality'] })}>
              <option value="high">High — best visuals, 30 fps tracking</option>
              <option value="balanced">Balanced — fewer particles</option>
              <option value="low">Low — for slower devices</option>
            </select>
          </div>
          <button className="btn small ghost" onClick={reset}>Reset all settings</button>
        </div>
      )}
    </aside>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}
