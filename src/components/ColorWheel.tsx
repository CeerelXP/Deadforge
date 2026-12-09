import { useEffect, useRef, useState } from "react";
import { hsvToRgb, parseHex, rgbToHsv, toHex, type Rgb } from "../vfx/color";

const SIZE = 170;

/** Hue / saturation wheel, a brightness slider and a hex box. */
export default function ColorWheel({ value, onChange }: { value: Rgb; onChange: (c: Rgb) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [hsv, setHsv] = useState<[number, number, number]>(() => rgbToHsv(value));
  const [hex, setHex] = useState(toHex(value));
  const [hexBad, setHexBad] = useState(false);

  // Follow outside changes (for example another page of the tool) without losing the hue
  // when the color is grey or black.
  useEffect(() => {
    const mine = hsvToRgb(hsv[0], hsv[1], hsv[2]);
    if (mine.some((x, i) => x !== value[i])) {
      setHsv(rgbToHsv(value));
      setHex(toHex(value));
    }
  }, [value]);

  // Paint the disc for the current brightness.
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    const img = ctx.createImageData(SIZE, SIZE);
    const R = SIZE / 2;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const dx = x + 0.5 - R, dy = y + 0.5 - R, d = Math.hypot(dx, dy);
        const i = (y * SIZE + x) * 4;
        if (d > R) {
          img.data[i + 3] = 0;
          continue;
        }
        const h = (Math.atan2(dy, dx) * 180) / Math.PI;
        const [r, g, b] = hsvToRgb(h, Math.min(1, d / R), hsv[2]);
        img.data[i] = r;
        img.data[i + 1] = g;
        img.data[i + 2] = b;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [hsv[2]]);

  function commit(h: number, s: number, v: number) {
    setHsv([h, s, v]);
    const rgb = hsvToRgb(h, s, v);
    setHex(toHex(rgb));
    setHexBad(false);
    onChange(rgb);
  }

  function pick(e: React.PointerEvent) {
    const rect = e.currentTarget.getBoundingClientRect();
    const R = rect.width / 2;
    const dx = e.clientX - rect.left - R, dy = e.clientY - rect.top - R;
    const h = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
    commit(h, Math.min(1, Math.hypot(dx, dy) / R), hsv[2]);
  }

  // Marker position from hue and saturation.
  const a = (hsv[0] * Math.PI) / 180, rr = (hsv[1] * SIZE) / 2;
  const mx = SIZE / 2 + Math.cos(a) * rr, my = SIZE / 2 + Math.sin(a) * rr;
  const rgb = hsvToRgb(hsv[0], hsv[1], hsv[2]);

  return (
    <div className="wheel">
      <div
        className="wheel-disc"
        style={{ width: SIZE, height: SIZE }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          pick(e);
        }}
        onPointerMove={(e) => e.buttons === 1 && pick(e)}
      >
        <canvas ref={canvas} width={SIZE} height={SIZE} />
        <span className="wheel-dot" style={{ left: mx, top: my, background: toHex(rgb) }} />
      </div>
      <div className="wheel-side">
        <span className="wheel-swatch" style={{ background: toHex(rgb) }} />
        <label>
          Brightness
          <input type="range" min={0} max={1} step={0.01} value={hsv[2]} onChange={(e) => commit(hsv[0], hsv[1], +e.target.value)} />
        </label>
        <label>
          Hex
          <input
            className={hexBad ? "bad" : ""}
            value={hex}
            maxLength={7}
            spellCheck={false}
            onChange={(e) => {
              setHex(e.target.value);
              const p = parseHex(e.target.value);
              setHexBad(!p);
              if (p) {
                setHsv(rgbToHsv(p));
                onChange(p);
              }
            }}
          />
        </label>
      </div>
    </div>
  );
}
