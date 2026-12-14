import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { midiToName, scaleNoteFromRoot, stringMidis } from '../audio/notes';
import { ControlPanel } from '../components/ControlPanel';
import { KeyboardGuide } from '../components/KeyboardGuide';
import { Logo } from '../components/Logo';
import { Tutorial } from '../components/Tutorial';
import { INSTRUMENT_IDS, MOODS, PRESETS, TUTORIAL_KEY } from '../config/constants';
import { InstrumentController, type Snapshot } from '../engine/instrumentController';
import type { InstrumentId, Settings } from '../types';

interface Props {
  settings: Settings;
  update: (p: Partial<Settings>) => void;
  reset: () => void;
  initialAction: 'play' | 'demo';
  onExit: () => void;
}

const EMPTY: Snapshot = { mode: 'idle', camera: 'off', cameraMessage: '', audio: 'off', hands: 0, fps: 0, inferMs: 0, voices: 0, gesture: '', instrumentActive: false, notes: [], lastPluck: null, demo: null, calibrating: null, devices: [] };

const CAM_LABEL: Record<Snapshot['camera'], string> = {
  off: 'Camera off',
  requesting: 'Waiting for permission…',
  'loading-model': 'Loading hand model…',
  live: 'Camera live',
  denied: 'Permission denied',
  'no-camera': 'No camera found',
  error: 'Camera error',
};

function seen(): boolean {
  try {
    return localStorage.getItem(TUTORIAL_KEY) === '1';
  } catch {
    return false;
  }
}

export function Workspace({ settings, update, reset, initialAction, onExit }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const ctrl = useRef<InstrumentController | null>(null);
  const updateRef = useRef(update);
  updateRef.current = update;
  const [snap, setSnap] = useState<Snapshot>(EMPTY);
  const [help, setHelp] = useState(() => initialAction === 'play' && !seen());
  const [perf, setPerf] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);

  useEffect(() => {
    const c = new InstrumentController(canvasRef.current!, videoRef.current!, {
      onSnapshot: setSnap,
      onCalibrated: (speed) => updateRef.current({ calibratedSpeed: speed }),
      onInstrumentCue: (id) => updateRef.current({ instrument: id }),
    });
    ctrl.current = c;
    if (initialAction === 'demo') {
      c.startDemo();
      void c.ensureAudio();
    }
    return () => {
      c.destroy();
      ctrl.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    ctrl.current?.applySettings(settings);
  }, [settings]);

  useEffect(() => {
    ctrl.current?.setPerformance(perf);
  }, [perf]);

  useEffect(() => {
    const onFs = () => {
      if (!document.fullscreenElement) setPerf(false);
    };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const closeHelp = useCallback(() => {
    setHelp(false);
    try {
      localStorage.setItem(TUTORIAL_KEY, '1');
    } catch {
      /* ignore */
    }
  }, []);

  const enterPerf = () => {
    setPerf(true);
    document.documentElement.requestFullscreen?.().catch(() => undefined);
  };
  const exitPerf = () => {
    setPerf(false);
    if (document.fullscreenElement) void document.exitFullscreen();
  };
  const cycleInstrument = (d: number) => {
    const i = INSTRUMENT_IDS.indexOf(settings.instrument);
    update({ instrument: INSTRUMENT_IDS[(i + d + INSTRUMENT_IDS.length) % INSTRUMENT_IDS.length] as InstrumentId });
  };

  const noteNames = useMemo(() => {
    if (settings.mode === 'sway') {
      const mood = MOODS[settings.swayMood];
      return Array.from({ length: settings.stringCount }, (_, i) => midiToName(scaleNoteFromRoot(mood.root, i, mood.scale, settings.octave)));
    }
    return stringMidis(settings.stringCount, settings.scale, settings.octave).map(midiToName);
  }, [settings.mode, settings.stringCount, settings.scale, settings.octave, settings.swayMood]);
  const lastNote = snap.notes.length ? snap.notes[snap.notes.length - 1].note : '—';
  const camOn = snap.camera === 'live' || snap.camera === 'requesting' || snap.camera === 'loading-model';
  const camErr = snap.camera === 'denied' || snap.camera === 'no-camera' || snap.camera === 'error';

  return (
    <div className={'workspace' + (perf ? ' perf' : '')}>
      <header className="topbar">
        <button className="logo-btn" onClick={onExit} aria-label="Back to start screen"><Logo size={30} /></button>
        <div className="pills" aria-live="polite">
          <span className={'pill ' + (snap.camera === 'live' ? 'ok' : camErr ? 'bad' : '')}>{CAM_LABEL[snap.camera]}</span>
          <span className={'pill ' + (snap.audio === 'ready' ? 'ok' : 'warn')}>{snap.audio === 'ready' ? 'Audio on' : 'Audio waiting for a click/key'}</span>
          {snap.mode === 'demo' && <span className="pill demo">DEMO MODE</span>}
        </div>
        <div className="top-actions">
          {camOn ? (
            <button className="btn small" onClick={() => ctrl.current?.stopCamera()}>Stop camera</button>
          ) : (
            <button className="btn small primary" onClick={() => ctrl.current?.startCamera()}>Start camera</button>
          )}
          <button className="btn small" onClick={() => (snap.mode === 'demo' ? ctrl.current?.exitDemo() : ctrl.current?.startDemo())}>
            {snap.mode === 'demo' ? 'Exit demo' : 'Demo mode'}
          </button>
          <button className="btn small" onClick={enterPerf}>Performance</button>
          <button className="btn small ghost" onClick={() => setHelp(true)}>Help</button>
          <button className="btn small ghost panel-toggle" onClick={() => setPanelOpen((o) => !o)} aria-expanded={panelOpen}>Controls</button>
        </div>
      </header>

      <main className="main">
        <section className="stage-col">
          <div className="stage">
            <video ref={videoRef} className="vid" playsInline muted aria-hidden="true" />
            <canvas ref={canvasRef} className="stage-canvas" role="img" aria-label="Virtual strings instrument" />

            <div className="hud tl">
              {snap.mode !== 'idle' && <span className="chip">{snap.gesture}</span>}
              {snap.camera === 'live' && (
                <span className="chip">{snap.hands} hand{snap.hands === 1 ? '' : 's'}</span>
              )}
            </div>
            <div className="hud tr metrics" aria-label="Performance metrics">
              <span>{snap.fps} fps</span>
              {snap.camera === 'live' && <span>{snap.inferMs} ms track</span>}
              <span>{snap.voices} voices</span>
            </div>
            <div className="note-big" aria-live="off">{lastNote}</div>

            {camErr && snap.cameraMessage && (
              <div className="banner" role="alert">
                <p>{snap.cameraMessage}</p>
                <div className="banner-actions">
                  <button className="btn small primary" onClick={() => ctrl.current?.startCamera()}>Try again</button>
                  <button className="btn small" onClick={() => ctrl.current?.startDemo()}>Use Demo Mode</button>
                </div>
              </div>
            )}
            {snap.camera === 'loading-model' && <div className="banner soft"><p>Loading the on-device hand-tracking model…</p></div>}
            {snap.audio !== 'ready' && snap.mode !== 'idle' && <div className="banner soft low"><p>Click or press any key to enable sound.</p></div>}

            {snap.demo && (
              <div className="demo-bar" role="region" aria-label="Demo controls">
                <div className="demo-text">
                  <strong>Demo {snap.demo.step + 1}/7 · {snap.demo.label}</strong>
                  <span>{snap.demo.finished ? 'Demo complete. Restart it or exit to play yourself.' : snap.demo.detail}</span>
                  <div className="bar"><i style={{ width: `${snap.demo.progress * 100}%` }} /></div>
                </div>
                <div className="demo-actions">
                  <button className="btn small" disabled={snap.demo.finished} onClick={() => ctrl.current?.pauseDemo(!snap.demo!.paused)}>{snap.demo.paused ? 'Resume' : 'Pause'}</button>
                  <button className="btn small" onClick={() => ctrl.current?.restartDemo()}>Restart</button>
                  <button className="btn small ghost" onClick={() => ctrl.current?.exitDemo()}>Exit</button>
                </div>
              </div>
            )}

            {perf && (
              <div className="perf-bar">
                <button className="btn small" onClick={() => cycleInstrument(-1)} aria-label="Previous instrument">‹</button>
                <strong>{PRESETS[settings.instrument].label}</strong>
                <button className="btn small" onClick={() => cycleInstrument(1)} aria-label="Next instrument">›</button>
                <input type="range" min={0} max={1} step={0.01} value={settings.volume} onChange={(e) => update({ volume: Number(e.target.value) })} aria-label="Volume" />
                <button className="btn small" aria-pressed={settings.muted} onClick={() => update({ muted: !settings.muted })}>{settings.muted ? 'Unmute' : 'Mute'}</button>
                <button className="btn small primary" onClick={exitPerf}>Exit</button>
              </div>
            )}
          </div>

          <KeyboardGuide count={settings.stringCount} notes={noteNames} lastPluck={snap.lastPluck} onPluck={(i) => void ctrl.current?.pluckIndex(i)} />
          {snap.mode === 'idle' && snap.camera === 'off' && (
            <p className="tip">Tip: press <b>Start camera</b> to play with your hands, or <b>Demo mode</b> for a guided 60-second tour. Switch to <b>Sway / Wave</b> mode in Controls for the kinetic ribbon.</p>
          )}
        </section>

        <div className={'panel-wrap' + (panelOpen ? ' open' : '')}>
          <ControlPanel settings={settings} update={update} reset={reset} devices={snap.devices} calibrating={snap.calibrating} onCalibrate={() => ctrl.current?.calibrate()} onRecenterSway={() => ctrl.current?.recenterSway()} />
        </div>
      </main>

      {help && (
        <Tutorial
          onClose={closeHelp}
          cameraLive={snap.camera === 'live'}
          onEnableCamera={() => void ctrl.current?.startCamera()}
          onNextInstrument={() => cycleInstrument(1)}
        />
      )}
    </div>
  );
}
