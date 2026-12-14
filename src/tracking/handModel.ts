import type { Hand, Pt, StageSize } from '../types';
import { dist } from '../utils/math';
import { videoToStage } from './transforms';

export const TIP_IDS = [4, 8, 12, 16, 20] as const;
const PALM_IDS = [0, 5, 9, 13, 17];

/** MediaPipe hand skeleton connections (21 landmarks). */
export const HAND_CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

/** Builds a stage-space Hand from stage-space landmarks. */
export function makeHand(id: number, landmarks: Pt[], stale: boolean, simulated: boolean): Hand {
  const palm = {
    x: PALM_IDS.reduce((s, i) => s + landmarks[i].x, 0) / PALM_IDS.length,
    y: PALM_IDS.reduce((s, i) => s + landmarks[i].y, 0) / PALM_IDS.length,
  };
  const tips = TIP_IDS.map((i) => landmarks[i]) as Hand['tips'];
  const palmSize = Math.max(1e-3, dist(landmarks[0], landmarks[9]));
  return { id, landmarks, palm, tips, pinch: dist(landmarks[4], landmarks[8]) / palmSize, stale, simulated };
}

/** Converts smoothed normalised landmarks to a stage-space Hand. */
export function handFromNormalized(id: number, norm: Pt[], stale: boolean, srcW: number, srcH: number, stage: StageSize, mirror: boolean): Hand {
  return makeHand(id, norm.map((p) => videoToStage(p, srcW, srcH, stage, mirror)), stale, false);
}
