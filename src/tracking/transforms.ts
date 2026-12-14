import type { Pt, StageSize } from '../types';

export interface CoverFit {
  scale: number;
  offX: number;
  offY: number;
}

/** "object-fit: cover" mapping of a source frame (srcW×srcH) into a stage. */
export function coverFit(srcW: number, srcH: number, stage: StageSize): CoverFit {
  const scale = Math.max(stage.w / Math.max(1, srcW), stage.h / Math.max(1, srcH));
  return { scale, offX: (stage.w - srcW * scale) / 2, offY: (stage.h - srcH * scale) / 2 };
}

/**
 * Maps a normalised (0..1) MediaPipe landmark to stage pixels.
 * The video preview and the landmarks use the SAME mapping, so they always line up, mirrored or not.
 */
export function videoToStage(p: Pt, srcW: number, srcH: number, stage: StageSize, mirror: boolean): Pt {
  const f = coverFit(srcW, srcH, stage);
  const x = p.x * srcW * f.scale + f.offX;
  const y = p.y * srcH * f.scale + f.offY;
  return { x: mirror ? stage.w - x : x, y };
}

/** Inverse of videoToStage. */
export function stageToVideo(p: Pt, srcW: number, srcH: number, stage: StageSize, mirror: boolean): Pt {
  const f = coverFit(srcW, srcH, stage);
  const sx = mirror ? stage.w - p.x : p.x;
  return { x: (sx - f.offX) / (srcW * f.scale), y: (p.y - f.offY) / (srcH * f.scale) };
}
