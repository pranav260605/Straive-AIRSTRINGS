import { coverFit } from '../tracking/transforms';
import { HAND_CONNECTIONS } from '../tracking/handModel';
import type { Hand, Pt, Quality, RibbonLayout, StageSize, StringLayout, SwayParams } from '../types';
import { clamp, lerp } from '../utils/math';

export interface RenderFrame {
  stage: StageSize;
  time: number;
  dt: number;
  layout: StringLayout | null;
  /** true when the layout comes from live hands (or demo); false = idle/ghost layout for pointer & keyboard */
  layoutLive: boolean;
  hands: Hand[];
  showLandmarks: boolean;
  video: { el: HTMLVideoElement; mirror: boolean } | null;
  demo: boolean;
  finale: boolean;
  pointers: Pt[];
  handles: [Pt, Pt] | null;
  grabs: Map<number, number>;
  quality: Quality;
  effects: boolean;
  performance: boolean;
  spectrum: Uint8Array<ArrayBuffer> | null;
  hint: string;
  /** Sway/Wave mode: when set, a single ribbon is drawn instead of the parallel strings. */
  ribbon: RibbonLayout | null;
  swayParams: SwayParams | null;
  swayHue: number;
}

interface Vib {
  amp: number;
  glow: number;
  phase: number;
  bend: number;
  at: number;
}
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  hue: number;
}
interface Pop {
  text: string;
  x: number;
  y: number;
  age: number;
  hue: number;
}

export const stringHue = (i: number, n: number) => lerp(185, 305, n > 1 ? i / (n - 1) : 0);

/** Canvas 2D renderer. Holds only visual state (vibration, particles); never touches React. */
export class StageRenderer {
  private vib: Vib[] = [];
  private particles: Particle[] = [];
  private pops: Pop[] = [];
  private flash = 0;
  private ribbonPlucks: { pos: number; amp: number; age: number }[] = [];

  /** Sway/Wave mode: registers a touch at ribbon fraction `pos` (0..1) so a wave ripples outward from it. */
  ribbonPluck(pos: number, intensity: number, at: Pt, note: string, hue: number, effects: boolean) {
    this.ribbonPlucks.push({ pos: clamp(pos, 0, 1), amp: 0.5 + 0.5 * intensity, age: 0 });
    if (this.ribbonPlucks.length > 20) this.ribbonPlucks.shift();
    this.pops.push({ text: note, x: at.x, y: at.y, age: 0, hue });
    if (this.pops.length > 14) this.pops.shift();
    if (effects) {
      for (let i = 0; i < 10; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = 30 + Math.random() * 110 * intensity;
        this.particles.push({ x: at.x, y: at.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 20, life: 0.4 + Math.random() * 0.4, hue });
      }
    }
  }

  pluck(index: number, intensity: number, at: Pt, note: string, n: number, quality: Quality, effects: boolean) {
    const v = (this.vib[index] ??= { amp: 0, glow: 0, phase: Math.random() * 6, bend: 0, at: 0.5 });
    v.amp = Math.max(v.amp, 6 + 22 * intensity);
    v.glow = 1;
    v.phase = Math.random() * 6;
    const hue = stringHue(index, n);
    this.pops.push({ text: note, x: at.x, y: at.y, age: 0, hue });
    if (this.pops.length > 14) this.pops.shift();
    if (effects && quality !== 'low') {
      const count = quality === 'high' ? 14 : 6;
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = 40 + Math.random() * 140 * intensity;
        this.particles.push({ x: at.x, y: at.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 30, life: 0.5 + Math.random() * 0.5, hue });
      }
      if (this.particles.length > 160) this.particles.splice(0, this.particles.length - 160);
    }
  }
  setBend(index: number, amountPx: number) {
    (this.vib[index] ??= { amp: 0, glow: 0, phase: 0, bend: 0, at: 0.5 }).bend = amountPx;
  }
  flashNow() {
    this.flash = 1;
  }

  /** Clears transient visuals (vibration, particles, note pops, ribbon ripples) — used when switching play mode. */
  clearTransient() {
    this.vib = [];
    this.particles = [];
    this.pops = [];
    this.ribbonPlucks = [];
  }

  render(ctx: CanvasRenderingContext2D, f: RenderFrame) {
    const { w, h } = f.stage;
    const dt = f.dt / 1000;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    this.background(ctx, f);
    if (f.ribbon) this.ribbonLine(ctx, f, dt);
    else if (f.layout) this.strings(ctx, f, dt);
    this.fx(ctx, f, dt);
    if (f.ribbon && f.layoutLive) this.anchors(ctx, f, f.ribbon.a, f.ribbon.b);
    else if (f.layout && f.layoutLive) this.anchors(ctx, f);
    if (f.handles) this.handleDots(ctx, f.handles);
    for (const hand of f.hands) this.hand(ctx, hand, f);
    for (const p of f.pointers) {
      ctx.strokeStyle = 'rgba(255,255,255,.7)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (f.performance && f.spectrum) this.spectrum(ctx, f);
    if (f.hint) {
      ctx.font = '600 18px "Sora Variable", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(200,225,255,.75)';
      ctx.fillText(f.hint, w / 2, h * 0.14);
      ctx.textAlign = 'left';
    }
    if (f.demo) this.demoBanner(ctx);
    if (this.flash > 0) {
      ctx.fillStyle = `rgba(120,240,255,${this.flash * 0.12})`;
      ctx.fillRect(0, 0, w, h);
      this.flash = Math.max(0, this.flash - dt * 2.5);
    }
  }

  private background(ctx: CanvasRenderingContext2D, f: RenderFrame) {
    const { w, h } = f.stage;
    ctx.fillStyle = '#05070f';
    ctx.fillRect(0, 0, w, h);
    if (f.video && f.video.el.readyState >= 2 && f.video.el.videoWidth) {
      const v = f.video.el;
      const fit = coverFit(v.videoWidth, v.videoHeight, f.stage);
      ctx.save();
      if (f.video.mirror) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      ctx.globalAlpha = 0.55;
      ctx.drawImage(v, fit.offX, fit.offY, v.videoWidth * fit.scale, v.videoHeight * fit.scale);
      ctx.restore();
      ctx.globalAlpha = 1;
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(5,7,15,.55)');
      g.addColorStop(1, 'rgba(10,6,30,.45)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    } else {
      const g = ctx.createRadialGradient(w / 2, h * 0.55, 20, w / 2, h * 0.55, Math.max(w, h) * 0.75);
      g.addColorStop(0, '#101a3a');
      g.addColorStop(0.55, '#080c1e');
      g.addColorStop(1, '#04050c');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      if (f.quality !== 'low') {
        ctx.strokeStyle = 'rgba(80,140,255,.05)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let y = h * 0.1; y < h; y += 56) {
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
        }
        ctx.stroke();
      }
    }
  }

  private strings(ctx: CanvasRenderingContext2D, f: RenderFrame, dt: number) {
    const L = f.layout!;
    const n = L.strings.length;
    const segs = f.quality === 'low' ? 20 : 44;
    const dim = f.layoutLive ? 1 : 0.4;
    const t = f.time / 1000;
    const finale = f.finale ? 1.25 : 1;
    const nx = L.normal.x;
    const ny = L.normal.y;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const s of L.strings) {
      const v = (this.vib[s.index] ??= { amp: 0, glow: 0, phase: 0, bend: 0, at: 0.5 });
      v.amp *= Math.exp(-dt * 2.4);
      if (v.amp < 0.05) v.amp = 0;
      v.glow *= Math.exp(-dt * 4.5);
      const grab = f.grabs.get(s.index);
      const bendPx = grab !== undefined ? grab * 90 : v.bend * 0;
      const hue = stringHue(s.index, n);
      const pts: Pt[] = [];
      for (let k = 0; k <= segs; k++) {
        const u = k / segs;
        const env = Math.sin(Math.PI * u);
        let d = v.amp * env * Math.cos(t * 88 + v.phase) + v.amp * 0.35 * Math.sin(3 * Math.PI * u) * Math.cos(t * 150 + v.phase);
        d += v.amp * 0.4 * Math.sin(2 * Math.PI * (u * 2 - t * 3)) * env * (v.glow > 0.05 ? 1 : 0);
        if (grab !== undefined) d += bendPx * (u < 0.5 ? u * 2 : (1 - u) * 2);
        pts.push({ x: lerp(s.p0.x, s.p1.x, u) + nx * d, y: lerp(s.p0.y, s.p1.y, u) + ny * d });
      }
      const path = () => {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
      };
      const glow = v.glow;
      if (f.effects) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `hsla(${hue},100%,60%,${(0.1 + glow * 0.35) * dim * finale})`;
        ctx.lineWidth = (f.performance ? 12 : 8) + glow * 8;
        path();
        ctx.stroke();
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.strokeStyle = `hsla(${hue},100%,${72 + glow * 18}%,${(0.55 + 0.45 * glow) * dim})`;
      ctx.lineWidth = (f.performance ? 3.2 : 2.2) + glow * 2.2;
      path();
      ctx.stroke();
      // note label
      ctx.font = `${f.performance ? 600 : 500} ${f.performance ? 15 : 12}px "Sora Variable", system-ui, sans-serif`;
      ctx.fillStyle = `hsla(${hue},100%,${75 + glow * 15}%,${(0.6 + glow * 0.4) * dim})`;
      ctx.fillText(s.note, s.p0.x + 16, s.p0.y - 7 - glow * 3);
    }
  }

  /** Sway/Wave mode: a single luminous ribbon whose shape blends a continuous sway/wave/glide motion
   * with discrete ripples that propagate outward from each touch/pluck point. */
  private ribbonLine(ctx: CanvasRenderingContext2D, f: RenderFrame, dt: number) {
    const r = f.ribbon!;
    const p = f.swayParams ?? { sway: 0, waveRate: 0, glide: 0, tension: 0.3 };
    const dim = f.layoutLive ? 1 : 0.4;
    const t = f.time / 1000;
    const hue = f.swayHue;
    const segs = f.quality === 'low' ? 28 : 64;
    const amp = 10 + p.tension * 26;

    this.ribbonPlucks = this.ribbonPlucks.filter((rp) => (rp.age += dt / 1000) < 1.6);

    const pts: Pt[] = [];
    for (let k = 0; k <= segs; k++) {
      const u = k / segs;
      const env = Math.sin(Math.PI * u);
      // continuous sway/wave/glide bed
      let d = amp * env * 0.4 * Math.sin(6 * u - t * (1.2 + p.waveRate * 6) + p.sway * 3);
      d += amp * 0.25 * p.glide * Math.sin(3 * u + t * 0.8);
      // discrete ripples from touches, travelling outward from their pluck position
      for (const rp of this.ribbonPlucks) {
        const dd = Math.abs(u - rp.pos);
        const wave = Math.sin(dd * 46 - rp.age * 22) * Math.exp(-dd * 5.5) * Math.exp(-rp.age * 2.6);
        d += rp.amp * 34 * wave;
      }
      pts.push({ x: lerp(r.a.x, r.b.x, u) + r.normal.x * d, y: lerp(r.a.y, r.b.y, u) + r.normal.y * d });
    }
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
    };
    const glowAmt = clamp(0.18 + p.waveRate * 0.3 + this.ribbonPlucks.length * 0.03, 0, 0.7);
    if (f.effects) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `hsla(${hue},100%,62%,${glowAmt * 0.55 * dim})`;
      ctx.lineWidth = (f.performance ? 20 : 14) + p.tension * 10;
      path();
      ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.strokeStyle = `hsla(${hue},100%,${74 + glowAmt * 14}%,${(0.6 + glowAmt * 0.4) * dim})`;
    ctx.lineWidth = (f.performance ? 4 : 3) + p.tension * 2;
    ctx.lineCap = 'round';
    path();
    ctx.stroke();
  }

  private anchors(ctx: CanvasRenderingContext2D, _f: RenderFrame, a?: Pt, b?: Pt) {
    const pts = a && b ? [a, b] : [_f.layout!.a, _f.layout!.b];
    for (const p of pts) {
      const g = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, 34);
      g.addColorStop(0, 'rgba(120,240,255,.55)');
      g.addColorStop(1, 'rgba(120,240,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 34, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private handleDots(ctx: CanvasRenderingContext2D, hs: [Pt, Pt]) {
    for (const p of hs) {
      ctx.strokeStyle = 'rgba(150,230,255,.75)';
      ctx.fillStyle = 'rgba(80,200,255,.18)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  private hand(ctx: CanvasRenderingContext2D, hand: Hand, f: RenderFrame) {
    if (!f.showLandmarks && !hand.simulated) return;
    const col = hand.simulated ? '255,90,220' : '60,235,255';
    const alpha = hand.stale ? 0.3 : 0.85;
    ctx.strokeStyle = `rgba(${col},${alpha * 0.7})`;
    ctx.lineWidth = 2;
    if (hand.simulated) ctx.setLineDash([6, 5]);
    ctx.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) {
      ctx.moveTo(hand.landmarks[a].x, hand.landmarks[a].y);
      ctx.lineTo(hand.landmarks[b].x, hand.landmarks[b].y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    hand.landmarks.forEach((p, i) => {
      const tip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
      ctx.fillStyle = tip ? `rgba(255,255,255,${alpha})` : `rgba(${col},${alpha})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, tip ? 5 : 3, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.fillStyle = `rgba(${col},${alpha * 0.4})`;
    ctx.beginPath();
    ctx.arc(hand.palm.x, hand.palm.y, 9, 0, Math.PI * 2);
    ctx.fill();
  }

  private fx(ctx: CanvasRenderingContext2D, f: RenderFrame, dt: number) {
    ctx.globalCompositeOperation = 'lighter';
    this.particles = this.particles.filter((p) => (p.life -= dt) > 0);
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 60 * dt;
      ctx.fillStyle = `hsla(${p.hue},100%,70%,${clamp(p.life * 1.6, 0, 1)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    this.pops = this.pops.filter((p) => (p.age += dt) < 1.1);
    ctx.textAlign = 'center';
    for (const p of this.pops) {
      const a = 1 - p.age / 1.1;
      ctx.font = `700 ${f.performance ? 26 : 20}px "Sora Variable", system-ui, sans-serif`;
      ctx.fillStyle = `hsla(${p.hue},100%,80%,${a})`;
      ctx.fillText(p.text, p.x, p.y - 18 - p.age * 46);
    }
    ctx.textAlign = 'left';
  }

  private spectrum(ctx: CanvasRenderingContext2D, f: RenderFrame) {
    const data = f.spectrum!;
    const { w, h } = f.stage;
    const bars = 56;
    const bw = w / bars;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < bars; i++) {
      const v = data[Math.floor((i / bars) * data.length * 0.7)] / 255;
      const bh = v * h * 0.22;
      ctx.fillStyle = `hsla(${stringHue(i, bars)},100%,60%,${0.18 + v * 0.35})`;
      ctx.fillRect(i * bw + 2, h - bh, bw - 4, bh);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  private demoBanner(ctx: CanvasRenderingContext2D) {
    const text = 'DEMO MODE — simulated hands, not camera tracking';
    ctx.font = '600 12px "Sora Variable", system-ui, sans-serif';
    const w = ctx.measureText(text).width + 24;
    ctx.fillStyle = 'rgba(255,79,216,.16)';
    ctx.strokeStyle = 'rgba(255,79,216,.7)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(14, 14, w, 28, 14);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffb3f0';
    ctx.fillText(text, 26, 32);
  }
}
