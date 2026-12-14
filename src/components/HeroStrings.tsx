import { useEffect, useRef } from 'react';
import { stringMidis } from '../audio/notes';
import { computeLayout } from '../gestures/stringGeometry';
import { StageRenderer } from '../visuals/renderer';

/** Decorative, silent, self-playing strings for the landing hero. Hover/touch plucks them visually. */
export function HeroStrings() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    const r = new StageRenderer();
    let raf = 0;
    let last = performance.now();
    let next = 0;
    let k = 0;
    const midis = stringMidis(8, 'pentatonic', 0);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let layoutRef: ReturnType<typeof computeLayout> | null = null;
    const size = () => {
      const b = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.floor(b.width * dpr));
      canvas.height = Math.max(1, Math.floor(b.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w: b.width, h: b.height };
    };
    let stage = size();
    const ro = new ResizeObserver(() => (stage = size()));
    ro.observe(canvas);
    let lastIdx = -1;
    const onMove = (e: PointerEvent) => {
      if (!layoutRef) return;
      const b = canvas.getBoundingClientRect();
      const y = e.clientY - b.top;
      const x = e.clientX - b.left;
      const idx = layoutRef.strings.findIndex((s) => Math.abs(s.p0.y - y) < 10);
      if (idx >= 0 && idx !== lastIdx) r.pluck(idx, 0.6, { x, y }, layoutRef.strings[idx].note, 8, 'high', true);
      lastIdx = idx;
    };
    canvas.addEventListener('pointermove', onMove);
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(100, now - last);
      last = now;
      const t = now / 1000;
      const a = { x: stage.w * 0.08, y: stage.h * (0.5 + Math.sin(t * 0.4) * 0.03) };
      const b = { x: stage.w * 0.92, y: stage.h * (0.5 - Math.sin(t * 0.4) * 0.03) };
      layoutRef = computeLayout(a, b, stage, midis);
      if (!reduce && now > next) {
        const i = [0, 2, 4, 5, 3, 6, 1, 7][k++ % 8];
        const s = layoutRef.strings[i];
        r.pluck(i, 0.5 + Math.random() * 0.4, { x: stage.w * (0.3 + Math.random() * 0.4), y: s.p0.y }, s.note, 8, 'high', true);
        next = now + 650 + Math.random() * 900;
      }
      r.render(ctx, { stage, time: now, dt, layout: layoutRef, layoutLive: true, hands: [], showLandmarks: false, video: null, demo: false, finale: false, pointers: [], handles: null, grabs: new Map(), quality: 'high', effects: true, performance: false, spectrum: null, hint: '', ribbon: null, swayParams: null, swayHue: 0 });
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener('pointermove', onMove);
    };
  }, []);
  return <canvas ref={ref} className="hero-canvas" aria-hidden="true" />;
}
