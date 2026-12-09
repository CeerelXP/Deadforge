import { useEffect, useRef } from "react";

/** Theme particles over the whole window. Clicks pass through. */
export type ParticleKind = "snow" | "petals" | "embers" | "motes" | "bubbles" | "stars";

/** Which themes get which particles. */
export const THEME_PARTICLES: Record<string, ParticleKind> = {
  christmas: "snow",
  arctic: "snow",
  sakura: "petals",
  sunset: "embers",
  crimson: "embers",
  deadlock: "embers",
  league: "motes",
  toxic: "bubbles",
  ocean: "bubbles",
  midnight: "stars",
};

type P = { x: number; y: number; r: number; s: number; d: number; a: number };

export default function Snow({ kind = "snow" }: { kind?: ParticleKind }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const g = c.getContext("2d")!;
    let w = 0;
    let h = 0;
    const fit = () => {
      w = c.width = window.innerWidth;
      h = c.height = window.innerHeight;
    };
    fit();
    window.addEventListener("resize", fit);
    const css = getComputedStyle(document.documentElement);
    const accent = css.getPropertyValue("--accent").trim() || "#fff";
    const lilac = css.getPropertyValue("--lilac").trim() || "#fff";
    const count = { snow: 90, petals: 34, embers: 46, motes: 40, bubbles: 28, stars: 70 }[kind];
    const rising = kind === "embers" || kind === "motes" || kind === "bubbles";
    const ps: P[] = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: kind === "bubbles" ? 2 + Math.random() * 5 : kind === "petals" ? 3 + Math.random() * 3 : 0.8 + Math.random() * 2.2,
      s: kind === "stars" ? 0 : 0.25 + Math.random() * (kind === "snow" ? 0.9 : 0.6),
      d: Math.random() * Math.PI * 2,
      a: Math.random() * Math.PI * 2,
    }));
    let raf = 0;
    let t = 0;
    const tick = () => {
      t += 1;
      g.clearRect(0, 0, w, h);
      for (const p of ps) {
        p.y += rising ? -p.s : p.s;
        p.d += 0.01;
        p.a += 0.02;
        if (kind !== "stars") p.x += Math.sin(p.d) * (kind === "petals" ? 0.9 : 0.4);
        if (!rising && p.y > h + 8) {
          p.y = -8;
          p.x = Math.random() * w;
        }
        if (rising && p.y < -8) {
          p.y = h + 8;
          p.x = Math.random() * w;
        }
        switch (kind) {
          case "snow":
            g.globalAlpha = 0.35 + p.r / 6;
            g.fillStyle = "#fff";
            g.beginPath();
            g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
            g.fill();
            break;
          case "petals":
            g.globalAlpha = 0.7;
            g.fillStyle = lilac;
            g.save();
            g.translate(p.x, p.y);
            g.rotate(p.a);
            g.beginPath();
            g.ellipse(0, 0, p.r, p.r * 0.55, 0, 0, Math.PI * 2);
            g.fill();
            g.restore();
            break;
          case "embers":
          case "motes": {
            g.globalAlpha = 0.45 + 0.35 * Math.sin(t * 0.05 + p.d * 3);
            g.fillStyle = kind === "motes" ? lilac : accent;
            g.shadowColor = g.fillStyle;
            g.shadowBlur = 8;
            g.beginPath();
            g.arc(p.x, p.y, p.r * 0.8, 0, Math.PI * 2);
            g.fill();
            g.shadowBlur = 0;
            break;
          }
          case "bubbles":
            g.globalAlpha = 0.35;
            g.strokeStyle = lilac;
            g.lineWidth = 1;
            g.beginPath();
            g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
            g.stroke();
            break;
          case "stars":
            g.globalAlpha = 0.25 + 0.6 * Math.abs(Math.sin(t * 0.01 + p.d * 5));
            g.fillStyle = "#fff";
            g.fillRect(p.x, p.y, p.r * 0.7, p.r * 0.7);
            break;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", fit);
    };
  }, [kind]);
  return <canvas ref={ref} className="snow" aria-hidden />;
}
