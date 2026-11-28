/**
 * A tank of water that fills to `level` (0..1): three layered waves, a lit crest and bubbles,
 * drawn on a canvas. The level moves on a spring, and every change of `splash` throws a burst of
 * extra wave height and bubbles (used when a donation lands).
 *
 * With reduced motion the water is drawn still, at its level.
 */
import { useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";

type Bubble = { x: number; y: number; r: number; v: number; wob: number };

const LAYERS = [
  // back to front: speed, wavelength (px), amplitude (px), colour
  { speed: 0.55, len: 420, amp: 10, phase: 1.7, fill: ["rgba(70, 120, 20, 0.55)", "rgba(20, 40, 8, 0.85)"] },
  { speed: -0.8, len: 300, amp: 8, phase: 0.6, fill: ["rgba(150, 215, 30, 0.6)", "rgba(40, 70, 10, 0.9)"] },
  { speed: 1.1, len: 520, amp: 12, phase: 3.1, fill: ["rgba(197, 248, 42, 0.95)", "rgba(90, 140, 15, 0.95)"] },
];

export function Waves({ level, splash = 0, className }: { level: number; splash?: number; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const target = useRef(level);
  const kick = useRef(0);
  const reduce = useReducedMotion();
  target.current = Math.max(0.035, Math.min(1, level));

  useEffect(() => {
    if (splash) kick.current = 1;
  }, [splash]);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;

    let w = 0;
    let h = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      w = c.clientWidth;
      h = c.clientHeight;
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(c);

    let cur = reduce ? target.current : 0;
    let vel = 0;
    let t = 0;
    let last = performance.now();
    let raf = 0;
    let lastKick = 0;
    const bubbles: Bubble[] = [];

    const surface = (x: number, base: number, L: (typeof LAYERS)[number], amp: number) =>
      base +
      Math.sin((x / L.len) * Math.PI * 2 + t * L.speed * 2 + L.phase) * amp +
      Math.sin((x / (L.len * 0.43)) * Math.PI * 2 - t * L.speed * 1.3) * amp * 0.35;

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      const base = h * (1 - cur);
      const boost = 1 + kick.current * 2.6;

      LAYERS.forEach((L, i) => {
        const amp = L.amp * boost * Math.min(1, w / 500);
        const offset = (LAYERS.length - 1 - i) * 7; // back layers sit a little higher
        const g = ctx.createLinearGradient(0, base - 20, 0, h);
        g.addColorStop(0, L.fill[0]);
        g.addColorStop(1, L.fill[1]);
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w + 8; x += 8) ctx.lineTo(x, surface(x, base - offset, L, amp));
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fillStyle = g;
        ctx.fill();

        if (i === LAYERS.length - 1) {
          // the lit crest on the front wave
          ctx.beginPath();
          for (let x = 0; x <= w + 8; x += 8) {
            const y = surface(x, base - offset, L, amp);
            x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
          }
          ctx.strokeStyle = "rgba(240, 255, 190, 0.9)";
          ctx.lineWidth = 2;
          ctx.shadowColor = "rgba(197, 248, 42, 0.9)";
          ctx.shadowBlur = 14;
          ctx.stroke();
          ctx.shadowBlur = 0;
        }
      });

      // bubbles, kept under the surface
      ctx.fillStyle = "rgba(240, 255, 200, 0.5)";
      ctx.strokeStyle = "rgba(240, 255, 200, 0.75)";
      ctx.lineWidth = 1;
      for (const b of bubbles) {
        if (b.y < base + 6) continue;
        ctx.beginPath();
        ctx.arc(b.x + Math.sin(t * 2 + b.wob) * 3, b.y, b.r, 0, Math.PI * 2);
        ctx.globalAlpha = Math.min(1, (b.y - base) / 60);
        ctx.stroke();
        ctx.globalAlpha *= 0.25;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;

      // the level follows its target on a slightly bouncy spring
      vel += (target.current - cur) * 14 * dt;
      vel *= Math.exp(-4.2 * dt);
      cur += vel * dt;
      kick.current *= Math.exp(-1.6 * dt);

      const base = h * (1 - cur);
      if (kick.current > 0.95 && now - lastKick > 500) {
        lastKick = now;
        for (let i = 0; i < 26; i++) bubbles.push({ x: Math.random() * w, y: h - Math.random() * 20, r: 2 + Math.random() * 5, v: 60 + Math.random() * 120, wob: Math.random() * 6 });
      }
      if (Math.random() < dt * 2.2 && h - base > 40) bubbles.push({ x: Math.random() * w, y: h + 6, r: 1.5 + Math.random() * 3.5, v: 25 + Math.random() * 45, wob: Math.random() * 6 });
      for (let i = bubbles.length - 1; i >= 0; i--) {
        bubbles[i].y -= bubbles[i].v * dt;
        if (bubbles[i].y < base) bubbles.splice(i, 1);
      }

      draw();
      raf = requestAnimationFrame(frame);
    };

    if (reduce) {
      draw();
      const still = new ResizeObserver(() => {
        cur = target.current;
        draw();
      });
      still.observe(c);
      return () => {
        ro.disconnect();
        still.disconnect();
      };
    }
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [reduce]);

  return <canvas ref={canvas} className={className} aria-hidden />;
}
