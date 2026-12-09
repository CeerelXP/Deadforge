// Color math shared by the page, the wheel and the preview. Same rules as crates/dl-vfx.
export type Rgb = [number, number, number];
export type Tweak = { hue: number; sat: number; val: number };

export function rgbToHsv([r, g, b]: Rgb): [number, number, number] {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === R) h = 60 * (((G - B) / d + 6) % 6);
    else if (max === G) h = 60 * ((B - R) / d + 2);
    else h = 60 * ((R - G) / d + 4);
  }
  return [h, max === 0 ? 0 : d / max, max];
}

export function hsvToRgb(h: number, s: number, v: number): Rgb {
  h = ((h % 360) + 360) % 360;
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  const t: Rgb[] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]];
  const [r, g, b] = t[Math.min(5, Math.floor(h / 60))];
  return [r, g, b].map((p) => Math.round(Math.max(0, Math.min(1, p + m)) * 255)) as Rgb;
}

export function tweaked(rgb: Rgb, t: Tweak): Rgb {
  const [h, s, v] = rgbToHsv(rgb);
  return hsvToRgb(h + t.hue, Math.min(1, s * t.sat), Math.min(1, v * t.val));
}

/** Move a color to the picked color's hue and saturation. Keeps its own brightness if asked. */
export function toPicked(rgb: Rgb, pick: Rgb, keepBrightness: boolean): Rgb {
  const [ph, ps, pv] = rgbToHsv(pick);
  const [, , v] = rgbToHsv(rgb);
  return hsvToRgb(ph, ps, keepBrightness ? v : pv);
}

export const toHex = ([r, g, b]: Rgb) =>
  "#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("");

export function parseHex(s: string): Rgb | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(s.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const css = (c: Rgb) => `rgb(${c[0]}, ${c[1]}, ${c[2]})`;

/** How the page recolors: shift sliders, or move everything to a picked color. */
export type Recolor =
  | { mode: "shift"; t: Tweak }
  | { mode: "pick"; color: Rgb; keepBrightness: boolean };

export function applyRecolor(rgb: Rgb, r: Recolor): Rgb {
  return r.mode === "shift" ? tweaked(rgb, r.t) : toPicked(rgb, r.color, r.keepBrightness);
}
