import { useEffect, useRef, useState } from "react";
import { Pipette } from "lucide-react";
import { hsvToRgb, parseHex, rgbToHsv, toHex, type Rgb } from "../vfx/color";

type Hsv = [number, number, number];

/** A few starting colors that read well as ability effects. */
const PRESETS: Rgb[] = [
  [255, 64, 64],
  [255, 140, 30],
  [255, 214, 60],
  [80, 230, 110],
  [40, 210, 230],
  [60, 120, 255],
  [150, 80, 255],
  [240, 70, 200],
  [255, 255, 255],
];

/** Drag inside an element: calls `f` with the pointer position as 0..1 on each axis. */
function useDrag(f: (x: number, y: number) => void) {
  const ref = useRef<HTMLDivElement>(null);
  const fn = useRef(f);
  fn.current = f;
  const down = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el) return;
    el.setPointerCapture(e.pointerId);
    const at = (ev: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      fn.current(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)));
    };
    at(e);
    const move = (ev: PointerEvent) => at(ev);
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };
  return { ref, onPointerDown: down };
}

/**
 * Color picker: a saturation / brightness square, a hue slider, an eyedropper (picks any color on
 * screen), a hex box and a row of quick colors. Everything is CSS gradients, so it costs nothing
 * to draw.
 */
export default function ColorPicker({ value, onChange }: { value: Rgb; onChange: (c: Rgb) => void }) {
  const [hsv, setHsv] = useState<Hsv>(() => rgbToHsv(value));
  const [hex, setHex] = useState(toHex(value));
  const [hexBad, setHexBad] = useState(false);

  // Follow outside changes without losing the hue when the color is grey or black.
  useEffect(() => {
    const mine = hsvToRgb(hsv[0], hsv[1], hsv[2]);
    if (mine.some((x, i) => x !== value[i])) {
      setHsv(rgbToHsv(value));
      setHex(toHex(value));
      setHexBad(false);
    }
  }, [value]);

  const set = (n: Hsv) => {
    setHsv(n);
    const rgb = hsvToRgb(n[0], n[1], n[2]);
    setHex(toHex(rgb));
    setHexBad(false);
    onChange(rgb);
  };
  const setRgb = (rgb: Rgb) => set(rgbToHsv(rgb));

  const square = useDrag((x, y) => set([hsv[0], x, 1 - y]));
  const hue = useDrag((x) => set([x * 360, hsv[1], hsv[2]]));

  const pure = toHex(hsvToRgb(hsv[0], 1, 1));
  const cur = toHex(hsvToRgb(hsv[0], hsv[1], hsv[2]));
  const canDrop = typeof (window as unknown as { EyeDropper?: unknown }).EyeDropper === "function";

  async function eyedrop() {
    try {
      const ED = (window as unknown as { EyeDropper: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper;
      const r = await new ED().open();
      const rgb = parseHex(r.sRGBHex);
      if (rgb) setRgb(rgb);
    } catch {
      /* closed with Esc */
    }
  }

  return (
    <div className="cpick">
      <div className="cpick-sv" style={{ background: pure }} ref={square.ref} onPointerDown={square.onPointerDown}>
        <div className="cpick-sv-white" />
        <div className="cpick-sv-black" />
        <div className="cpick-knob" style={{ left: `${hsv[1] * 100}%`, top: `${(1 - hsv[2]) * 100}%`, background: cur }} />
      </div>
      <div className="cpick-hue" ref={hue.ref} onPointerDown={hue.onPointerDown} title="Hue">
        <div className="cpick-knob bar" style={{ left: `${(hsv[0] / 360) * 100}%`, background: pure }} />
      </div>
      <div className="cpick-row">
        {canDrop && (
          <button className="cpick-icon" title="Pick a color from anywhere on screen" onClick={eyedrop}>
            <Pipette size={15} />
          </button>
        )}
        <span className="cpick-swatch" style={{ background: cur }} />
        <input
          className={"cpick-hex" + (hexBad ? " bad" : "")}
          value={hex}
          spellCheck={false}
          onChange={(e) => {
            setHex(e.target.value);
            const rgb = parseHex(e.target.value);
            setHexBad(!rgb);
            if (rgb) {
              setHsv(rgbToHsv(rgb));
              onChange(rgb);
            }
          }}
        />
      </div>
      <div className="cpick-presets">
        {PRESETS.map((p) => (
          <button key={p.join()} className="cpick-preset" style={{ background: toHex(p) }} title={toHex(p)} onClick={() => setRgb(p)} />
        ))}
      </div>
    </div>
  );
}
