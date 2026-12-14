import type { Pt, StageSize } from '../types';
import { LEVEL_BOTTOM, LEVEL_TOP, PITCH_REGION_END, PITCH_REGION_START, zoneBounds } from './handMapping';
import { ZONE_COUNT } from './music';

export interface ZoneLabel {
  roman: string;
  name: string;
}

export interface SynthRenderFrame {
  stage: StageSize;
  time: number;
  dt: number;
  video: { el: HTMLVideoElement; mirror: boolean } | null;
  pitchHand: Pt | null;
  exprHand: Pt | null;
  /** active zone (the chord/note currently sounding) or null when silent */
  zone: number | null;
  zones: ZoneLabel[];
  chordName: string;
  noteNames: string;
  level: number;
  hue: number;
  presetLabel: string;
  waveform: Uint8Array | null;
  pinchActive: boolean;
  /** 0..1 how "closed" the pinch is (for the ring animation) */
  pinchProgress: number;
  presetFlash: number;
  hint: string;
}

const FONT = '"Sora Variable", system-ui, sans-serif';

/**
 * The holographic synthesizer's canvas: the live camera, seven glowing note zones for the left
 * hand, a loudness ladder for the right hand, and fluid waves driven by what is actually sounding.
 * This single canvas is BOTH what the local player sees and what is broadcast to the other player
 * (see VideoBroadcaster), so everything meaningful is drawn here rather than as DOM overlay.
 */
export class SynthRenderer {
  private energy = 0;
  private zoneGlow = new Array<number>(ZONE_COUNT).fill(0);
  private phase = 0;
  private flash = 0;

  render(ctx: CanvasRenderingContext2D, f: SynthRenderFrame) {
    const { w, h } = f.stage;
    const dt = Math.min(0.1, f.dt / 1000);
    this.phase += dt;
    const active = f.zone !== null;
    this.energy += ((active ? 0.25 + 0.75 * f.level : 0) - this.energy) * Math.min(1, dt * 6);
    for (let z = 0; z < ZONE_COUNT; z++) {
      const target = f.zone === z ? 1 : 0;
      this.zoneGlow[z] += (target - this.zoneGlow[z]) * Math.min(1, dt * (target ? 14 : 5));
    }
    this.flash = Math.max(f.presetFlash, this.flash - dt * 1.6);
    const hue = f.hue;

    // 1 — backdrop: the actual camera picture, clearly visible, with a navy tint for contrast
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#070a1c');
    bg.addColorStop(1, '#04050c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    const hasVideo = !!(f.video && f.video.el.readyState >= 2 && f.video.el.videoWidth);
    if (hasVideo) {
      const v = f.video!.el;
      ctx.save();
      if (f.video!.mirror) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      const scale = Math.max(w / v.videoWidth, h / v.videoHeight);
      ctx.drawImage(v, (w - v.videoWidth * scale) / 2, (h - v.videoHeight * scale) / 2, v.videoWidth * scale, v.videoHeight * scale);
      ctx.restore();
      ctx.fillStyle = 'rgba(5,8,22,0.38)';
      ctx.fillRect(0, 0, w, h);
    } else {
      // no camera yet: a deliberate instrument backdrop, never an empty box
      const glow = ctx.createRadialGradient(w * 0.5, h * 0.62, 10, w * 0.5, h * 0.62, Math.max(w, h) * 0.7);
      glow.addColorStop(0, `hsla(${hue},80%,35%,0.35)`);
      glow.addColorStop(1, 'rgba(4,5,12,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
    }

    // 2 — the seven note zones (left hand)
    const x0 = w * PITCH_REGION_START;
    const x1 = w * PITCH_REGION_END;
    ctx.fillStyle = 'rgba(5,8,22,0.28)';
    ctx.fillRect(x0, 0, x1 - x0, h);
    for (let z = 0; z < ZONE_COUNT; z++) {
      const { x0: a, x1: b } = zoneBounds(z);
      const zx = a * w;
      const zw = (b - a) * w;
      const g = this.zoneGlow[z];
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, `hsla(${200 + z * 12},90%,60%,${0.05 + g * 0.3})`);
      grad.addColorStop(1, `hsla(${230 + z * 12},90%,55%,${0.1 + g * 0.45})`);
      ctx.fillStyle = grad;
      ctx.fillRect(zx + 1, 0, zw - 2, h);
      ctx.strokeStyle = `hsla(${200 + z * 12},90%,70%,${0.25 + g * 0.65})`;
      ctx.lineWidth = 1 + g * 1.5;
      ctx.beginPath();
      ctx.moveTo(zx, 0);
      ctx.lineTo(zx, h);
      ctx.stroke();
      const lab = f.zones[z];
      if (lab) {
        ctx.textAlign = 'center';
        ctx.fillStyle = `rgba(235,244,255,${0.55 + g * 0.45})`;
        ctx.font = `700 ${Math.max(11, Math.min(20, zw * 0.3))}px ${FONT}`;
        ctx.fillText(lab.name, zx + zw / 2, h - 34);
        ctx.fillStyle = `rgba(160,200,255,${0.5 + g * 0.4})`;
        ctx.font = `600 ${Math.max(9, Math.min(13, zw * 0.19))}px ${FONT}`;
        ctx.fillText(lab.roman, zx + zw / 2, h - 16);
      }
    }
    ctx.strokeStyle = 'rgba(120,190,255,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x1, 0);
    ctx.lineTo(x1, h);
    ctx.stroke();

    // 3 — fluid waves + the real output waveform
    this.drawWaves(ctx, f, w, h, hue);

    // 4 — loudness ladder (right hand)
    const lx = w * 0.9;
    const top = h * LEVEL_TOP;
    const bot = h * LEVEL_BOTTOM;
    ctx.fillStyle = 'rgba(5,8,22,0.4)';
    ctx.fillRect(w * 0.5, 0, w * 0.5, h);
    ctx.lineCap = 'round';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(160,190,255,0.18)';
    ctx.beginPath();
    ctx.moveTo(lx, top);
    ctx.lineTo(lx, bot);
    ctx.stroke();
    const fillY = bot - (bot - top) * f.level;
    const lg = ctx.createLinearGradient(0, bot, 0, top);
    lg.addColorStop(0, 'hsl(210,100%,60%)');
    lg.addColorStop(1, `hsl(${hue},100%,70%)`);
    ctx.strokeStyle = lg;
    ctx.beginPath();
    ctx.moveTo(lx, bot);
    ctx.lineTo(lx, fillY);
    ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.textAlign = 'right';
    ctx.font = `600 11px ${FONT}`;
    ctx.fillStyle = 'rgba(200,220,255,0.8)';
    ctx.fillText('LOUDER', lx - 14, top + 4);
    ctx.fillText('SOFTER', lx - 14, bot + 4);
    ctx.textAlign = 'left';

    // 5 — hands
    if (f.pitchHand) this.orb(ctx, f.pitchHand, '80,225,255', 14, 1);
    if (f.exprHand) {
      ctx.strokeStyle = `hsla(${hue},100%,75%,0.35)`;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.moveTo(w * 0.5, f.exprHand.y);
      ctx.lineTo(w, f.exprHand.y);
      ctx.stroke();
      ctx.setLineDash([]);
      this.orb(ctx, f.exprHand, '200,130,255', 14, 1);
      const r = 34 - 18 * f.pinchProgress;
      ctx.strokeStyle = f.pinchActive ? 'rgba(255,255,255,0.95)' : 'rgba(220,170,255,0.6)';
      ctx.lineWidth = f.pinchActive ? 4 : 2;
      ctx.beginPath();
      ctx.arc(f.exprHand.x, f.exprHand.y, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 6 — readouts (burnt into the canvas so the remote player sees them too)
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(190,215,255,0.85)';
    ctx.font = `700 11px ${FONT}`;
    ctx.fillText('LEFT HAND · NOTES', 14, 22);
    ctx.textAlign = 'right';
    ctx.fillText('RIGHT HAND · VOLUME  ·  PINCH = NEW SOUND', w - 14, 22);
    ctx.textAlign = 'left';
    ctx.font = `800 ${Math.max(18, Math.min(30, w * 0.04))}px ${FONT}`;
    ctx.fillStyle = f.zone !== null ? '#f2f8ff' : 'rgba(200,220,255,0.5)';
    ctx.fillText(f.zone !== null ? f.chordName : '—', 14, 58);
    ctx.font = `600 12px ${FONT}`;
    ctx.fillStyle = `hsl(${hue},100%,78%)`;
    ctx.fillText(f.zone !== null ? f.noteNames : '', 14, 78);
    ctx.textAlign = 'right';
    ctx.font = `800 ${Math.max(14, Math.min(22, w * 0.03))}px ${FONT}`;
    ctx.fillStyle = `hsl(${hue},100%,${72 + this.flash * 20}%)`;
    ctx.fillText(f.presetLabel, w - 14, 50);
    ctx.textAlign = 'left';

    if (f.hint) {
      ctx.textAlign = 'center';
      ctx.font = `700 ${Math.max(13, Math.min(18, w * 0.026))}px ${FONT}`;
      const tw = ctx.measureText(f.hint).width;
      ctx.fillStyle = 'rgba(5,8,22,0.7)';
      ctx.fillRect(w / 2 - tw / 2 - 14, h * 0.42 - 20, tw + 28, 34);
      ctx.fillStyle = '#eaf4ff';
      ctx.fillText(f.hint, w / 2, h * 0.42 + 3);
      ctx.textAlign = 'left';
    }
  }

  private drawWaves(ctx: CanvasRenderingContext2D, f: SynthRenderFrame, w: number, h: number, hue: number) {
    const cy = h * 0.58;
    const e = this.energy;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineWidth = 2.5;
    const layers = [
      { amp: 0.09, freq: 1.7, speed: 1.1, hue: hue, a: 0.55 },
      { amp: 0.06, freq: 2.9, speed: -1.6, hue: hue + 50, a: 0.4 },
      { amp: 0.04, freq: 4.4, speed: 2.3, hue: 190, a: 0.35 },
    ];
    for (const L of layers) {
      ctx.strokeStyle = `hsla(${L.hue},100%,65%,${L.a * (0.25 + 0.75 * e)})`;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 6) {
        const u = x / w;
        const env = 0.35 + 0.65 * Math.sin(u * Math.PI);
        const y = cy + Math.sin(u * Math.PI * 2 * L.freq + this.phase * L.speed * 2) * h * L.amp * (0.12 + e) * env;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    if (f.waveform && e > 0.02) {
      ctx.strokeStyle = `hsla(185,100%,80%,${0.35 + 0.4 * e})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const n = f.waveform.length;
      const step = Math.max(1, Math.floor(n / 220));
      for (let i = 0; i < n; i += step) {
        const x = (i / n) * w;
        const y = cy + ((f.waveform[i] - 128) / 128) * h * 0.22;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  private orb(ctx: CanvasRenderingContext2D, p: Pt, rgb: string, r: number, a: number) {
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2.6);
    g.addColorStop(0, `rgba(${rgb},${0.95 * a})`);
    g.addColorStop(0.4, `rgba(${rgb},${0.45 * a})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${0.9 * a})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
}
