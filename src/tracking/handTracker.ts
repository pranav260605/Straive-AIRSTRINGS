import type { HandLandmarker } from '@mediapipe/tasks-vision';
import { MODEL_FALLBACK_URL, MODEL_FILE } from '../config/constants';
import type { Pt } from '../types';

export type TrackerState = 'idle' | 'loading' | 'ready' | 'error';

/** Thin wrapper around MediaPipe's Hand Landmarker (runs fully in-browser, WASM + GPU/CPU). */
export class HandTracker {
  state: TrackerState = 'idle';
  error = '';
  private lm: HandLandmarker | null = null;
  private lastVideoTime = -1;
  private loading: Promise<void> | null = null;

  load(sensitivity = 0.5): Promise<void> {
    if (this.lm) return Promise.resolve();
    this.loading ??= this.doLoad(sensitivity).finally(() => (this.loading = null));
    return this.loading;
  }

  private async doLoad(sensitivity: number) {
    this.state = 'loading';
    try {
      // lazy-load the MediaPipe bundle only when the camera is actually used
      const { FilesetResolver, HandLandmarker: HL } = await import('@mediapipe/tasks-vision');
      const base = new URL('wasm', document.baseURI).href;
      const fileset = await FilesetResolver.forVisionTasks(base);
      const conf = confidenceFor(sensitivity);
      const models = [new URL(MODEL_FILE, document.baseURI).href, MODEL_FALLBACK_URL];
      let lastErr: unknown = null;
      for (const modelAssetPath of models) {
        for (const delegate of ['GPU', 'CPU'] as const) {
          try {
            this.lm = await HL.createFromOptions(fileset, {
              baseOptions: { modelAssetPath, delegate },
              runningMode: 'VIDEO',
              numHands: 2,
              minHandDetectionConfidence: conf,
              minHandPresenceConfidence: conf,
              minTrackingConfidence: conf,
            });
            this.state = 'ready';
            return;
          } catch (e) {
            lastErr = e;
          }
        }
      }
      throw lastErr ?? new Error('model load failed');
    } catch (e) {
      this.state = 'error';
      this.error = e instanceof Error ? e.message : String(e);
      throw e;
    }
  }

  setSensitivity(s: number) {
    const c = confidenceFor(s);
    void this.lm?.setOptions({ minHandDetectionConfidence: c, minHandPresenceConfidence: c, minTrackingConfidence: c });
  }

  /** Returns normalised landmarks per detected hand (empty if no new frame). */
  detect(video: HTMLVideoElement, nowMs: number): Pt[][] | null {
    if (!this.lm || video.readyState < 2 || video.videoWidth === 0) return null;
    if (video.currentTime === this.lastVideoTime) return null;
    this.lastVideoTime = video.currentTime;
    const res = this.lm.detectForVideo(video, nowMs);
    return res.landmarks.map((hand) => hand.map((p) => ({ x: p.x, y: p.y })));
  }

  resetFrameClock() {
    this.lastVideoTime = -1;
  }

  close() {
    this.lm?.close();
    this.lm = null;
    this.state = 'idle';
  }
}

const confidenceFor = (s: number) => 0.7 - 0.4 * Math.min(1, Math.max(0, s));
