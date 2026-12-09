# VFX Editor: find particle colors, preview a recolor

Request: work on the VFX recolor. Zip after each addition. Write what was done and how.

## What you can do now
1. Open a VPK in the VPK Browser.
2. Open the **VFX Editor** tab. It lists every `.vpcf_c` in the VPK (mod over game). Filter box on top.
3. Click a file. A table shows every color in it: swatch + RGB, the field name (`m_ColorMin`, `m_ConstantColor`, ...) and the particle class it sits in (`C_INIT_RandomColor`, ...).
4. Move **Hue / Saturation / Brightness**. The "After" column updates live.

## NOT done: saving
The recolored file is not written. Preview only. Reason below.

## How it works
- `crates/dl-vfx/src/lib.rs`, no file access, works on a `serde_json::Value` tree:
  - `scan`: walks the tree. A field counts as a color if its name has `color` or `tint` (not `scale`, `bias`, `blend`, `bits`) and it is an array of 3 or 4 numbers. Whole numbers 0..255 = `bytes`. Fractions 0..1 = `unit`.
  - `tweak_rgb`: hue shift, saturation, brightness, optional tint, in that order. Alpha is never touched.
  - `recolor` / `set_color`: change the tree in place, for all slots or only chosen paths (JSON pointers like `/m_Initializers/3/m_ColorMin`).
- `crates/dl-vfx/src/adapter.rs`: turns morphic's KV3 value into that tree (`decode_kv3_resource`, same call `dl-voice` uses). Only Object, Array, String and `as_f64` numbers are handled. Bools and other types become null.
- `src-tauri/src/main.rs`: new command `vfx_scan(path)`.
- `src/pages/VfxRecolor.tsx`: the page. The preview color math is a copy of the Rust math in TypeScript.

## Why saving is missing
Writing a `.vpcf_c` needs a KV3 encoder (rebuild the binary data block and resource header). I do not know if morphic has one, and the sandbox has no network to read its source. The adapter tree drops some types, so it cannot be written back as is.
Two ways to finish it:
- Find the function in morphic: in your cargo git checkout of vpkmerge, search `pub fn` for `kv3` or `vpcf` or `encode`. Send me the names.
- Or send one real `.vpcf_c` so I can write a byte patcher for it.

## Checked
- Sandbox has no Rust and no network: **nothing Rust was compiled** (dl-vfx, adapter, Tauri command, plus dl-audio from before).
- The TypeScript color math was run under node: red +120 = green, -120 = blue, grey stays grey, saturation 0 = white, brightness 0.5 halves.
- The `dl-vfx` tests (scan, hue, saturation, tint, limited recolor, unit scale) were written by hand and traced by hand. Run `cargo test -p dl-vfx`.
- `tsc` and `vite build` were not run (no `node_modules`, no network).

## Not checked
- Real Deadlock particle files. Color field names beyond the common ones may be missed (vector expressions, gradients stored differently).
- morphic `Value` variants: if `as_f64` does not read integers, `scan_vpcf` finds nothing. Tell me.
