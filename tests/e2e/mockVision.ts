/**
 * TEST-ONLY stand-in for @mediapipe/tasks-vision, used by vite.e2e.config.ts to build a variant of
 * the app that runs the REAL pipeline (camera → tracker → gesture/synth engines → audio → WebRTC)
 * in a headless browser with a fake webcam. A page script scripts the "hands" by setting
 * window.__fakeHands = [{ x, y, pinch? }, ...] in SCREEN fractions (0..1, as the mirrored player sees them).
 * It is never part of the shipped build.
 */
type Pt = { x: number; y: number; z: number };

function makeHand(sx: number, sy: number, pinch: boolean): Pt[] {
  // The stage is mirrored (raw x flipped) and shows the middle 90% of a 16:9 frame in its 16:10 box (cover crop).
  const cx = 0.05 + (1 - sx) * 0.9;
  const cy = sy;
  const p = (x: number, y: number): Pt => ({ x, y, z: 0 });
  const L: Pt[] = new Array(21);
  L[0] = p(cx, cy + 0.1);
  L[1] = p(cx - 0.03, cy + 0.07);
  L[2] = p(cx - 0.055, cy + 0.04);
  L[3] = p(cx - 0.075, cy + 0.01);
  L[4] = pinch ? p(cx - 0.04, cy - 0.12) : p(cx - 0.095, cy - 0.02);
  const xs = [-0.03, -0.01, 0.01, 0.03];
  [5, 9, 13, 17].forEach((base, i) => {
    L[base] = p(cx + xs[i], cy);
    L[base + 1] = p(cx + xs[i] * 1.1, cy - 0.05);
    L[base + 2] = p(cx + xs[i] * 1.2, cy - 0.09);
    L[base + 3] = p(cx + xs[i] * 1.3, cy - 0.13);
  });
  if (pinch) L[8] = p(cx - 0.04, cy - 0.12);
  return L;
}

export const FilesetResolver = { forVisionTasks: async () => ({}) };

export class HandLandmarker {
  static async createFromOptions() {
    return new HandLandmarker();
  }
  setOptions() {
    return Promise.resolve();
  }
  close() {}
  detectForVideo() {
    const hands = ((window as unknown as { __fakeHands?: { x: number; y: number; pinch?: boolean }[] }).__fakeHands ?? []).map((h) => makeHand(h.x, h.y, !!h.pinch));
    return { landmarks: hands, worldLandmarks: [], handedness: [], handednesses: [] };
  }
}
