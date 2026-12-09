# VFX tab fills itself from your custom VPK

Request: same idea as the voicelines, auto import the vfx when in the VFX editor for custom VPKs.

## What changed
- Open a VPK in the VPK Browser, then open the **VFX Editor** tab. It reads the particle files (`.vpcf_c`) of **your VPK only**, scans each one for colors, and opens the first file that has colors. Nothing to click first.
- Left list shows a color count per file. Two tick boxes:
  - **only files with colors** (on): hides particle files with no colors found.
  - **also show game particles** (off): adds the game VPK's particle files. Those are scanned only when you click them.
- Opening another VPK reloads the tab by itself. If your VPK has no particles, the tab says so.

## How
- `src-tauri/src/main.rs`: new command `vfx_list(include_game)`. It uses the layered view (`Layers::search`) so each file knows if it is `mod` or `game`, keeps only `mod` by default, reads each one and counts colors with `dl_vfx::scan_vpcf`. Sorted by path. Replaces the old `search_vpk` call in the page, which had a row cap and no origin.
- `src/pages/VfxRecolor.tsx`: runs `vfx_list` on tab show, on VPK change and when the game box toggles. Keeps your selected file if it is still in the list.
- Same idea as voicelines (scope to the custom VPK first), but by file origin, not by hero. Hero grouping for particles is not built: I do not know the folder layout for hero particles.

## Still not done
- Saving a recolored `.vpcf_c`. Needs a KV3 writer (see `2026-12-08-1030-vfx-recolor-scan.md`).

## Checked
- Not compiled, no Rust in the sandbox. `Origin` derives `Copy` and `PartialEq`, `Layers::search` yields `(Origin, &VpkEntry)`, checked by reading `dl-vpk`.
- `tsc` and `vite build` not run (no `node_modules`, no network).
- Large mods: the tab scans every particle file of the VPK in one go. If it feels slow, tell me and I will make it lazy.
