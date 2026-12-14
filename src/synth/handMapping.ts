import type { Pt } from '../types';
import { clamp } from '../utils/math';
import { ZONE_COUNT } from './music';

/** Fraction of the stage width (from the left) that belongs to the pitch hand. Everything right of it is the expression hand. */
export const PITCH_REGION_END = 0.5;
export const PITCH_REGION_START = 0.05;

export interface StageHand {
  /** stage-normalised palm centre, 0..1, y down (already mirrored if the preview is mirrored) */
  x: number;
  y: number;
  /** raw video-normalised landmarks for gesture shape (pinch) */
  landmarks: Pt[];
}

export interface HandRoles {
  pitch: StageHand | null;
  expression: StageHand | null;
}

/**
 * Splits the visible hands into the PITCH hand (plays the notes) and the EXPRESSION hand
 * (volume/brightness + pinch). With two hands the left one on screen is the pitch hand; with one
 * hand, which half of the stage it is in decides. The stage is mirrored (selfie view) so "left on
 * screen" is the player's left hand.
 */
export function assignRoles(hands: StageHand[]): HandRoles {
  const sorted = [...hands].sort((a, b) => a.x - b.x);
  if (sorted.length >= 2) return { pitch: sorted[0], expression: sorted[sorted.length - 1] };
  if (sorted.length === 1) {
    const h = sorted[0];
    return h.x < PITCH_REGION_END ? { pitch: h, expression: null } : { pitch: null, expression: h };
  }
  return { pitch: null, expression: null };
}

/**
 * Which of the 7 musical zones a pitch-hand x position falls in. `prev` adds hysteresis so a hand
 * resting on a border does not flicker between two chords.
 */
export function zoneFromX(x: number, prev: number | null, hysteresis = 0.22): number {
  const t = clamp((x - PITCH_REGION_START) / (PITCH_REGION_END - PITCH_REGION_START), 0, 0.99999);
  const raw = t * ZONE_COUNT;
  if (prev === null) return Math.floor(raw);
  // stay in the previous zone until we are clearly (hysteresis × a zone width) inside the next one
  if (raw >= prev - hysteresis && raw < prev + 1 + hysteresis) return prev;
  return Math.floor(raw);
}

/** Centre x (stage fraction) of a zone — used by the renderer. */
export function zoneBounds(zone: number): { x0: number; x1: number } {
  const span = (PITCH_REGION_END - PITCH_REGION_START) / ZONE_COUNT;
  return { x0: PITCH_REGION_START + zone * span, x1: PITCH_REGION_START + (zone + 1) * span };
}

export const LEVEL_TOP = 0.15;
export const LEVEL_BOTTOM = 0.85;
/** Higher hand = stronger sound. y is stage-normalised, 0 at the top. Returns 0..1. */
export function levelFromY(y: number): number {
  return clamp((LEVEL_BOTTOM - y) / (LEVEL_BOTTOM - LEVEL_TOP), 0, 1);
}

/** Thumb-tip to index-tip distance relative to hand size (wrist → middle knuckle). Small = pinching. */
export function pinchRatio(l: Pt[], aspect = 16 / 9): number {
  if (l.length < 21) return 1;
  const d = (a: Pt, b: Pt) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);
  const size = d(l[0], l[9]) || 1e-6;
  return d(l[4], l[8]) / size;
}

/** Pinch with hysteresis (close below `on`, open above `off`) so a hovering hand cannot chatter. */
export class PinchDetector {
  private pinched = false;
  constructor(
    private on = 0.3,
    private off = 0.5,
  ) {}
  /** returns true on the frame the pinch CLOSES (rising edge) */
  update(ratio: number): boolean {
    if (!this.pinched && ratio < this.on) {
      this.pinched = true;
      return true;
    }
    if (this.pinched && ratio > this.off) this.pinched = false;
    return false;
  }
  get active() {
    return this.pinched;
  }
  reset() {
    this.pinched = false;
  }
}
