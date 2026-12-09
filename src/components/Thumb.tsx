import { useEffect, useRef, useState, type ReactNode } from "react";

const cache = new Map<string, string>();
// Decoding is CPU work in the backend: a few at a time keeps scrolling smooth.
let running = 0;
const waiting: (() => void)[] = [];
const slot = () =>
  new Promise<void>((res) => {
    if (running < 4) {
      running++;
      res();
    } else waiting.push(() => (running++, res()));
  });
const free = () => {
  running--;
  waiting.shift()?.();
};

/** Forget cached thumbnails (after an edit changed what they show). */
export const clearThumbs = (prefix = "") => {
  for (const k of [...cache.keys()]) if (k.startsWith(prefix)) cache.delete(k);
};

/** An image that loads only once it scrolls into view. `load` returns a data URL ("" = none). */
export default function Thumb({ id, load, fallback, className }: { id: string; load: () => Promise<string>; fallback: ReactNode; className?: string }) {
  const [src, setSrc] = useState<string | null>(cache.get(id) ?? null);
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (cache.has(id)) {
      setSrc(cache.get(id)!);
      return;
    }
    setSrc(null);
    let live = true;
    const el = host.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (es) => {
        if (!es.some((e) => e.isIntersecting)) return;
        io.disconnect();
        void slot().then(() =>
          load()
            .then((u) => {
              cache.set(id, u);
              if (live) setSrc(u);
            })
            .catch(() => {
              cache.set(id, "");
              if (live) setSrc("");
            })
            .finally(free),
        );
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => {
      live = false;
      io.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  return (
    <div ref={host} className={"thumb" + (className ? " " + className : "") + (src === null ? " loading-shimmer" : "")}>
      {src ? <img src={src} alt="" draggable={false} /> : fallback}
    </div>
  );
}
