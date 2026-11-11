/**
 * Win moment shared by the Relax games (#154): a short burst of theme-
 * coloured particles over the game stage. Decorative only — the game's own
 * status line announces the result — and skipped with reduced motion.
 */
import { useEffect, useRef } from "react";
import { sprayParticles, stepParticles, type Particle } from "./particles";

const KINDS = ["--accent", "--ok", "--warn", "--text"] as const;
type Kind = (typeof KINDS)[number];

export function WinBurst() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w < 10 || h < 10) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const cs = getComputedStyle(canvas);
    const colors = Object.fromEntries(
      KINDS.map((k) => [k, cs.getPropertyValue(k).trim() || "#888"]),
    ) as Record<Kind, string>;

    let particles: Particle<Kind>[] = [];
    const speed = Math.min(520, Math.max(260, h * 0.9));
    for (const [i, fx] of [0.25, 0.5, 0.75].entries()) {
      for (const kind of KINDS) {
        sprayParticles(particles, {
          x: w * fx,
          y: Math.min(h * 0.45, 260) + (i === 1 ? -20 : 0),
          count: 9,
          speed,
          kind,
          lift: 0.7,
          life: [0.9, 1.7],
        });
      }
    }
    let last = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      particles = stepParticles(particles, dt, 620);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      for (const p of particles) {
        ctx.globalAlpha = Math.min(1, (p.life / p.max) * 1.6);
        ctx.fillStyle = colors[p.kind];
        const size = p.size * 2.2;
        // Shape varies with the colour, so the burst is not colour-only.
        if (p.kind === "--ok") {
          ctx.beginPath();
          ctx.arc(p.x, p.y, size / 2, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.kind === "--warn") {
          ctx.beginPath();
          ctx.moveTo(p.x, p.y - size / 2);
          ctx.lineTo(p.x + size / 2, p.y + size / 2);
          ctx.lineTo(p.x - size / 2, p.y + size / 2);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillRect(p.x - size / 2, p.y - size / 2, size, p.kind === "--text" ? size / 2 : size);
        }
      }
      ctx.globalAlpha = 1;
      if (particles.length > 0) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={ref} className="relax-burst" aria-hidden="true" />;
}
