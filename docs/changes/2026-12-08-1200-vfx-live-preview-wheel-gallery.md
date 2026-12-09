# VFX Editor: hero-only list, live preview, color wheel + hex, "All effects" gallery

Request: show all the hero's VFX only once the VPK is loaded; a preview of the color you pick (wheel + hex); a live preview of the VFX playing, with the recolor applied live.

## What you can do now
1. **Hero scope.** Open a custom VPK. The VFX Editor detects the hero from the VPK's own file paths (same rule as voicelines: a folder or file name that matches a hero from the game's voice events) and lists that VPK's particle files. Tick "also this hero's game particles" to add the game's particles of that same hero. Never the whole game.
2. **Live playback.** Pick a file: it plays in the editor. Pause, Restart, Zoom. **before / after** draws the original on the left and your recolor on the right, both from the same simulation.
3. **Two ways to recolor** (applies to the preview, the table and every tile):
   - *Shift colors*: hue, saturation, brightness sliders.
   - *Pick a color*: a color wheel (hue + saturation), brightness slider, and a **hex box** you can type in. Everything moves to the picked hue/saturation; "keep each color's brightness" is on by default so dark parts stay dark.
4. **All effects** tab: a grid of live mini previews of every effect of that hero (24 per page, Prev/Next, Pause all, Restart all) with the recolor on. Click a tile to open it in the editor.

## How
- `src/vfx/sim.ts`: reads the decoded particle JSON and builds a small simulation. It understands: continuous and burst emitters, lifetime, radius, random color, alpha, spawn sphere + speed, start velocity, gravity and drag, fade in/out, radius over life, color over life, sprite texture, additive blend. Particles are drawn as sprites seen from the side (x across, z up) and the view auto-fits the effect.
- `src/vfx/color.ts`: color math (hue/sat/brightness, "move to picked color", hex).
- `src/components/EffectPreview.tsx`: canvas player. Loads the sprite texture through the existing `preview_texture` path (soft circle if not found), tints it per particle with the recolor.
- `src/components/ColorWheel.tsx`: wheel drawn on a canvas, drag to pick, brightness slider, hex box.
- `src/pages/VfxRecolor.tsx`: the page (file name unchanged, component is the VFX Editor).
- `src-tauri/src/main.rs`: `vfx_list` now returns `{ heroes, files }`, files carry a `hero`; new `vfx_data(path)` gives the full decoded JSON. Hero names come from the voice index (built once if needed).

## Limits (read this)
- The preview is an **approximation**, not the game's renderer. Not covered: models, ribbons/trails, lighting, control points, sub-effects (`m_Children`), noise/turbulence, many other operators. An effect built mostly from those will look different or sparse. The line under the preview lists which settings were actually read.
- Hero detection only works for names that exist in the game's voice events and appear as a folder or file prefix in the particle path. If your VPK's paths do not follow that, no hero is found and "also this hero's game particles" adds nothing.
- Saving a recolored `.vpcf_c` is still not built (needs a KV3 writer).

## Checked
- `src/vfx/sim.ts` and `color.ts` run under node (`node --experimental-strip-types tests-js/vfx-sim.test.mjs`): emitter parsing, particle counts, bursts, looping of finite effects, empty data, hue shift, pick-color, hex parse. All pass.
- NOT checked: Rust (no toolchain here, nothing compiled), `tsc`, `vite build`, and nothing was run in a browser or Tauri window. The wheel, the canvas drawing and the gallery are untested. Expect small type or runtime errors; send me the text.
