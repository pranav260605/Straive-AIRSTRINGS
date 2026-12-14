import { CameraError, CameraManager } from '../tracking/camera';
import { HandAssociator } from '../tracking/handAssociator';
import { HandTracker } from '../tracking/handTracker';
import { videoToStage } from '../tracking/transforms';
import type { Pt, StageSize } from '../types';
import { clamp } from '../utils/math';
import { assignRoles, levelFromY, PITCH_REGION_END, PITCH_REGION_START, PinchDetector, pinchRatio, zoneFromX, type StageHand } from './handMapping';
import { chordForDegree, DEFAULT_KEY, noteLabel, ZONE_COUNT, type MusicKey } from './music';
import { DEFAULT_PRESET, nextPreset, presetById, voiceZone, type PresetId } from './presets';
import { SynthEngine } from './synthEngine';
import { SynthRenderer } from './synthRenderer';

export type SynthCameraStatus = 'off' | 'requesting' | 'loading-model' | 'live' | 'denied' | 'no-camera' | 'error';

export interface SynthSettings {
  volume: number;
  muted: boolean;
  mirror: boolean;
  showPreview: boolean;
}
export const DEFAULT_SYNTH_SETTINGS: SynthSettings = { volume: 0.8, muted: false, mirror: true, showPreview: true };

export interface SynthSnapshot {
  camera: SynthCameraStatus;
  cameraMessage: string;
  audio: 'off' | 'ready' | 'blocked';
  hands: number;
  fps: number;
  presetId: PresetId;
  presetLabel: string;
  chordName: string;
  noteNames: string;
  zone: number | null;
  level: number;
  pinching: boolean;
}

export interface SynthControllerCallbacks {
  onSnapshot: (s: SynthSnapshot) => void;
  onPresetChange?: (id: PresetId) => void;
}

const KEY_ZONES: Record<string, number> = { '1': 0, '2': 1, '3': 2, '4': 3, '5': 4, '6': 5, '7': 6 };
/** A chord change needs at least this long since the last one — a hard stop against jitter-driven chatter. */
const MIN_CHANGE_MS = 110;
/** The pitch hand can drop out of tracking for a moment without the sound stopping. */
const PITCH_HOLD_MS = 380;
const PRESET_COOLDOWN_MS = 1100;

/**
 * Owns the synthesizer player's camera, hand tracking, sound engine, canvas and render loop.
 * Same lifecycle shape as the guitar's InstrumentController, but fully independent code (the
 * guitar's engine files are never imported here).
 *
 * "Desired vs applied" design: each frame works out what SHOULD be sounding (zone, preset, key,
 * level) and only then touches the audio engine when that differs from what is applied. That keeps
 * audio unlock timing, preset switching and key changes from ever leaving the sound out of step.
 */
export class SynthController {
  readonly engine = new SynthEngine();
  private renderer = new SynthRenderer();
  private tracker = new HandTracker();
  private associator = new HandAssociator();
  private camera = new CameraManager();
  private pinch = new PinchDetector();
  private settings: SynthSettings = { ...DEFAULT_SYNTH_SETTINGS };
  private stage: StageSize = { w: 640, h: 360 };
  private raf = 0;
  private lastFrame = 0;
  private lastInfer = 0;
  private cam: SynthCameraStatus = 'off';
  private camMsg = '';

  private preset: PresetId = DEFAULT_PRESET;
  private key: MusicKey = DEFAULT_KEY;
  private zone: number | null = null;
  private level = 0.55;
  private exprLevel = 0.55;
  private lastPitchSeen = 0;
  private lastExprSeen = 0;
  private lastZoneChange = 0;
  private lastPresetChange = -9999;
  private presetFlash = 0;
  private handsCount = 0;
  private pitchHand: Pt | null = null;
  private exprHand: Pt | null = null;
  private pinchProgress = 0;
  private hadExpr = false;
  private applied: { zone: number | null; preset: PresetId; key: string } = { zone: null, preset: DEFAULT_PRESET, key: '' };
  private lastExprPush = 0;
  // mouse / keyboard fallback (so the instrument can be tried and tested without a camera)
  private manual: { zone: number | null; level: number | null; down: boolean } = { zone: null, level: null, down: false };
  private heldKeys: number[] = [];

  private fpsFrames = 0;
  private fpsT = 0;
  private fps = 0;
  private dirty = true;
  private lastEmit = 0;
  private lastTick = 0;
  private disposed = false;
  private ro: ResizeObserver;
  private cleanups: (() => void)[] = [];

  constructor(
    private canvas: HTMLCanvasElement,
    private video: HTMLVideoElement,
    private cb: SynthControllerCallbacks,
  ) {
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
    this.bindEvents();
    this.raf = requestAnimationFrame(this.frame);
    if (new URLSearchParams(location.search).has('debug')) {
      (window as unknown as { __ORCHESTRA_SYNTH__: unknown }).__ORCHESTRA_SYNTH__ = {
        controller: this,
        state: () => ({ zone: this.zone, preset: this.preset, level: this.level, notes: this.engine.activeNotes, camera: this.cam, audio: this.engine.state }),
      };
    }
  }

  applySettings(s: SynthSettings) {
    this.settings = s;
    this.engine.setParams({ volume: s.volume, muted: s.muted });
    this.dirty = true;
  }

  setKey(k: MusicKey) {
    this.key = k;
    this.dirty = true;
  }

  setPreset(id: PresetId) {
    if (id === this.preset) return;
    this.preset = id;
    this.presetFlash = 1;
    this.lastPresetChange = performance.now();
    this.cb.onPresetChange?.(id);
    this.dirty = true;
  }

  get presetId(): PresetId {
    return this.preset;
  }

  async ensureAudio(): Promise<boolean> {
    const ok = await this.engine.init();
    this.engine.setParams({ volume: this.settings.volume, muted: this.settings.muted });
    this.dirty = true;
    return ok;
  }

  async startCamera() {
    if (this.cam === 'live' || this.cam === 'requesting' || this.cam === 'loading-model') return;
    this.cam = 'requesting';
    this.camMsg = '';
    this.dirty = true;
    try {
      await this.camera.start(this.video);
      this.cam = 'loading-model';
      this.dirty = true;
      await this.tracker.load(0.5);
      this.tracker.resetFrameClock();
      this.associator.reset();
      this.pinch.reset();
      this.cam = 'live';
    } catch (e) {
      this.camera.stop(this.video);
      if (e instanceof CameraError) {
        this.cam = e.kind === 'denied' ? 'denied' : e.kind === 'no-camera' ? 'no-camera' : 'error';
        this.camMsg = e.message;
      } else {
        this.cam = 'error';
        this.camMsg = `Hand tracking could not be loaded (${e instanceof Error ? e.message : 'unknown'}). You can still play with the mouse (click + drag) or keys 1–7.`;
      }
    }
    this.dirty = true;
  }

  stopCamera() {
    this.camera.stop(this.video);
    this.associator.reset();
    this.pinch.reset();
    this.cam = 'off';
    this.camMsg = '';
    this.pitchHand = this.exprHand = null;
    this.handsCount = 0;
    this.dirty = true;
  }

  destroy() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.cleanups.forEach((c) => c());
    this.camera.stop(this.video);
    this.tracker.close();
    this.engine.releaseAll();
    void this.engine.dispose();
  }

  private resize() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(10, Math.floor(r.width));
    const h = Math.max(10, Math.floor(r.height));
    this.stage = { w, h };
    // compare BOTH dimensions (the drum pane only compared width, so a height-only resize left a stretched canvas)
    const cw = Math.floor(w * dpr);
    const ch = Math.floor(h * dpr);
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw;
      this.canvas.height = ch;
    }
    this.canvas.getContext('2d')!.setTransform(cw / w, 0, 0, ch / h, 0, 0);
  }

  private frame = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(100, now - (this.lastFrame || now));
    this.lastFrame = now;
    if (document.hidden) return;

    // --- 1. read the hands ------------------------------------------------------------------
    if (this.cam === 'live' && now - this.lastInfer >= 1000 / 30) {
      this.lastInfer = now;
      try {
        const raw = this.tracker.detect(this.video, now);
        if (raw) {
          const tracked = this.associator.update(raw, now).filter((t) => !t.stale);
          const vw = this.video.videoWidth || 640;
          const vh = this.video.videoHeight || 480;
          const hands: StageHand[] = tracked.map((t) => {
            const palm = videoToStage(this.palmOf(t.landmarks), vw, vh, this.stage, this.settings.mirror);
            return { x: palm.x / this.stage.w, y: palm.y / this.stage.h, landmarks: t.landmarks };
          });
          this.handsCount = hands.length;
          const roles = assignRoles(hands);
          this.applyRoles(roles.pitch, roles.expression, now, vw / vh);
        }
      } catch {
        /* a dropped frame is fine */
      }
    }

    // --- 2. decide what should sound ---------------------------------------------------------
    const manualOn = this.manual.down || this.heldKeys.length > 0;
    let wantZone = this.zone;
    if (manualOn) {
      wantZone = this.heldKeys.length ? this.heldKeys[this.heldKeys.length - 1] : this.manual.zone;
      if (this.manual.level !== null) this.exprLevel = this.manual.level;
    } else if (this.cam === 'live') {
      if (!this.pitchHand && now - this.lastPitchSeen > PITCH_HOLD_MS) wantZone = null;
      if (!this.exprHand && now - this.lastExprSeen > 700) this.exprLevel += (0.55 - this.exprLevel) * 0.04;
    } else {
      wantZone = null;
    }
    this.level += (this.exprLevel - this.level) * Math.min(1, dt / 70);

    if (wantZone !== this.zone && now - this.lastZoneChange >= MIN_CHANGE_MS) {
      this.zone = wantZone;
      this.lastZoneChange = now;
      this.dirty = true;
    }
    this.syncAudio(now);

    // --- 3. draw -----------------------------------------------------------------------------
    const ctx = this.canvas.getContext('2d')!;
    const preset = presetById(this.preset);
    const voiced = this.zone !== null ? voiceZone(preset, this.key, this.zone) : null;
    const zones = Array.from({ length: ZONE_COUNT }, (_, z) => {
      const c = chordForDegree(this.key, z);
      return { roman: c.roman, name: c.name };
    });
    this.presetFlash = Math.max(0, this.presetFlash - dt / 1000);
    this.renderer.render(ctx, {
      stage: this.stage,
      time: now,
      dt,
      video: this.cam === 'live' && this.settings.showPreview ? { el: this.video, mirror: this.settings.mirror } : null,
      pitchHand: this.pitchHand,
      exprHand: this.exprHand,
      zone: this.zone,
      zones,
      chordName: voiced ? this.chordText(voiced.chord.name, preset.voicing) : '',
      noteNames: voiced ? voiced.notes.map(noteLabel).join(' · ') : '',
      level: this.level,
      hue: preset.hue,
      presetLabel: preset.label,
      waveform: this.engine.ready ? this.engine.getWaveform() : null,
      pinchActive: this.pinch.active,
      pinchProgress: this.pinchProgress,
      presetFlash: this.presetFlash,
      hint: this.hint(),
    });

    this.fpsFrames++;
    if (now - this.fpsT >= 1000) {
      this.fps = (this.fpsFrames * 1000) / (now - this.fpsT);
      this.fpsFrames = 0;
      this.fpsT = now;
    }
    if (now - this.lastTick > 1000) {
      this.lastTick = now;
      this.engine.tick();
    }
    if (this.dirty || now - this.lastEmit > 250) {
      this.lastEmit = now;
      this.dirty = false;
      this.cb.onSnapshot({
        camera: this.cam,
        cameraMessage: this.camMsg,
        audio: this.engine.ready ? 'ready' : this.engine.state === 'uninitialised' ? 'off' : 'blocked',
        hands: this.handsCount,
        fps: Math.round(this.fps),
        presetId: this.preset,
        presetLabel: preset.label,
        chordName: voiced ? this.chordText(voiced.chord.name, preset.voicing) : '—',
        noteNames: voiced ? voiced.notes.map(noteLabel).join(' · ') : '',
        zone: this.zone,
        level: Math.round(this.level * 100) / 100,
        pinching: this.pinch.active,
      });
    }
  };

  /** Bass / lead show the note, pad-style presets show the chord. */
  private chordText(chordName: string, voicing: string): string {
    return voicing === 'lead' || voicing === 'root' ? noteLabel(voiceZone(presetById(this.preset), this.key, this.zone ?? 0).notes[0]).replace(/\d+$/, '') : chordName;
  }

  private applyRoles(pitch: StageHand | null, expr: StageHand | null, now: number, aspect: number) {
    const w = this.stage.w;
    const h = this.stage.h;
    if (pitch) {
      this.pitchHand = { x: pitch.x * w, y: pitch.y * h };
      this.lastPitchSeen = now;
      const z = zoneFromX(pitch.x, this.zone);
      if (z !== this.zone && now - this.lastZoneChange >= MIN_CHANGE_MS) {
        this.zone = z;
        this.lastZoneChange = now;
        this.dirty = true;
      }
    } else {
      this.pitchHand = null;
    }
    if (expr) {
      this.exprHand = { x: expr.x * w, y: expr.y * h };
      this.lastExprSeen = now;
      this.exprLevel = levelFromY(expr.y);
      const ratio = pinchRatio(expr.landmarks, aspect);
      this.pinchProgress = clamp((0.62 - ratio) / 0.32, 0, 1);
      // ignore a pinch on the very frame a hand first appears (a hand entering the picture is often half-closed)
      const closed = this.pinch.update(ratio);
      if (closed && this.hadExpr && now - this.lastPresetChange > PRESET_COOLDOWN_MS) this.setPreset(nextPreset(this.preset));
      this.hadExpr = true;
    } else {
      this.exprHand = null;
      this.pinchProgress = 0;
      this.pinch.reset();
      this.hadExpr = false;
    }
  }

  /** Pushes the desired state to the audio engine only when it differs from what is applied. */
  private syncAudio(now: number) {
    if (!this.engine.ready) return;
    if (now - this.lastExprPush > 33) {
      this.lastExprPush = now;
      this.engine.setExpression(this.level);
    }
    const keyId = `${this.key.root}-${this.key.mode}`;
    const a = this.applied;
    if (a.preset !== this.preset) {
      this.engine.setPreset(this.preset);
      a.preset = this.preset;
      a.zone = null; // force the held chord to be re-voiced in the new sound
    }
    if (a.zone === this.zone && a.key === keyId) return;
    a.zone = this.zone;
    a.key = keyId;
    if (this.zone === null) this.engine.setNotes([]);
    else this.engine.setNotes(voiceZone(presetById(this.preset), this.key, this.zone).notes);
  }

  private hint(): string {
    if (this.zone !== null) return '';
    if (this.cam === 'live') {
      if (this.handsCount === 0) return 'Raise your hands — left picks the note, right sets the volume';
      if (!this.pitchHand) return 'Bring your LEFT hand into the left half to play';
      return '';
    }
    if (this.cam === 'requesting' || this.cam === 'loading-model') return 'Starting camera…';
    return 'Press Start — or click and drag here to play with the mouse';
  }

  private palmOf(l: Pt[]): Pt {
    const ids = [0, 5, 9, 13, 17];
    return { x: ids.reduce((s, i) => s + l[i].x, 0) / ids.length, y: ids.reduce((s, i) => s + l[i].y, 0) / ids.length };
  }

  private bindEvents() {
    const c = this.canvas;
    const apply = (e: PointerEvent) => {
      const r = c.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      if (x < PITCH_REGION_END) this.manual.zone = zoneFromX(Math.max(x, PITCH_REGION_START), this.manual.zone);
      this.manual.level = levelFromY(y);
    };
    const down = (e: PointerEvent) => {
      void this.ensureAudio();
      c.setPointerCapture?.(e.pointerId);
      this.manual.down = true;
      apply(e);
    };
    const move = (e: PointerEvent) => {
      if (this.manual.down) apply(e);
    };
    const up = () => {
      this.manual.down = false;
      this.manual.zone = null;
      this.manual.level = null;
    };
    c.addEventListener('pointerdown', down);
    c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    const keydown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
      if (e.key in KEY_ZONES) {
        void this.ensureAudio();
        this.heldKeys.push(KEY_ZONES[e.key]);
        this.exprLevel = Math.max(this.exprLevel, 0.6);
      } else if (e.key === 'n' || e.key === 'N') {
        this.setPreset(nextPreset(this.preset));
      }
    };
    const keyup = (e: KeyboardEvent) => {
      if (e.key in KEY_ZONES) this.heldKeys = this.heldKeys.filter((z) => z !== KEY_ZONES[e.key]);
    };
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    const release = () => this.camera.stop(this.video);
    window.addEventListener('pagehide', release);
    window.addEventListener('beforeunload', release);
    this.cleanups.push(
      () => c.removeEventListener('pointerdown', down),
      () => c.removeEventListener('pointermove', move),
      () => c.removeEventListener('pointerup', up),
      () => c.removeEventListener('pointercancel', up),
      () => window.removeEventListener('keydown', keydown),
      () => window.removeEventListener('keyup', keyup),
      () => window.removeEventListener('pagehide', release),
      () => window.removeEventListener('beforeunload', release),
    );
  }
}
