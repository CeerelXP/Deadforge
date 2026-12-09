# Deadlock Tool - dev log

Last update: 2026-12-08. Newest entry first. Add one entry every time a round of work ends.

---

## 2026-12-08 (later 5) - Layered VPK: mod over game

**Request.** Mods that are only a model swap have no VFX or voicelines in their VPK. Opening one should fill the gaps from the game's VPK (like Deadlock Mod Manager / the game itself), so voicelines and VFX can be browsed and edited.

**Note.** The zip had no layers code (the earlier pasted log was from a state not in the zip), so this was built from the zip as it was.

**What I built.**
- `dl-vpk` `Layers` (`layers.rs`): opened VPK on top, game VPK under it. Mod file wins, missing paths fall back to the game. `get/read/extract/entries/search/read_dir` on the merged view, each file tagged `mod` or `game`. `guess_game_vpk` looks above the opened file (mod folders inside `game/citadel`) and in usual Steam folders.
- `dl-voice`: `VoiceIndex::build(&Layers)`. A mod `.vsndevts_c` replaces the game file of the same path. New `origin` per event (`mod` if its event file or any clip is in the mod, else `game`), origin filter and facet.
- Tauri: `open_vpk(path, game_path?)` auto-finds the game VPK, new `set_game_vpk(path|null)`, every read (preview, model, voice audio, extract) goes through `Layers`. Opening the game VPK itself adds no layer.
- UI: bar under the toolbar (counts, game VPK path, Change / Remove, or "Game VPK..." when none found), `mod`/`game` tags in the file list and preview, From filter + tag on Voicelines. Game VPK path is remembered. Voicelines reloads when the opened VPK or game layer changes.

**Checked.** `cargo test -p dl-vpk`: 12 pass (4 new: mod wins, game fills, merged dirs/search, extract, remove/re-add base, guess). `dl-voice` compiled and its new origin test passed against a stub of morphic (sandbox Rust is 1.97, morphic needs 1.98). `tsc --noEmit` clean.
**NOT checked.** `src-tauri` does not compile here (same Rust version issue), so `main.rs` edits are unbuilt. Real pak01 + a real model-swap mod. Folder counts in the tree for mixed mod/game folders.
**Known limits.** Only whole files are layered. A VPK writer is still needed for saving edits as a new `pak##_dir.vpk`.

**Next.**
1. User runs `cargo test --workspace` and `pnpm tauri dev`, opens a model-swap VPK, checks the game VPK is found and Voicelines lists heroes.
2. Then editing: save clip, replace clip, VPK writer.

---

## 2026-12-08 (later 7) - Replace voicelines + pack VPK

Replace a take with MP3 (or ffmpeg-converted audio) via the clip-as-donor trick, save clip as mp3, pack opened mod + edits (or edits only) into `pak99_dir.vpk`, verified by reading it back. New: `dl-vpk::write_vpk`, `dl-voice::audio`. Details: `docs/changes/2026-12-08-0930-replace-voicelines-and-pack.md`. `main.rs` unbuilt here; in-game load untested.

---

## 2026-12-08 (later 6) - Scoped voicelines

Browser shows only the mod VPK. Voicelines show only the mod's hero(es), detected from its paths, editable in the page. Details: `docs/changes/2026-12-08-0900-scoped-voicelines.md`. `main.rs` unbuilt here; user to run.

---

## 2026-12-08 (later 4) - Voicelines: list, filter, play

**Request.** "Yes we do that" (voicelines next; earlier: filter voicelines, edit voicelines).

**What I built.**
- New crate `crates/dl-voice`: reads every `soundevents/vo/*.vsndevts_c` in the open VPK (binary KV3 via morphic), makes one row per event: event name, hero (from `context_name`, else file name), readable label (event name minus hero, `_hero_3d`, take numbers), perspective (self / ally / enemy / other), kind (ultimate, death, kill, pain, taunt, ability, objective, chat, other; guessed from label words), clip paths (`vsnd_files` + `_c`), duration (`vsnd_duration`). Filter: hero, kind, about, text (all words, in event / label / hero / clip path), min/max length, only-with-audio. Facets with counts for the UI. Logic follows vpkmerge `catalog.rs` (MIT), reimplemented on our `dl-vpk`.
- Audio: `morphic::extract_vsnd_mp3` pulls the MP3 appended to a `.vsnd_c`; the page plays it in an `<audio>` element from a Blob.
- Tauri commands: `voice_open` (builds index once per opened VPK, async), `voice_search` (filter + paging, 200 per page), `voice_audio`.
- Page `src/pages/Voicelines.tsx`: filter panel, result list (play, expand for event name, source file, every take), bottom player (play/pause, scrub, play-next). `App.tsx` now keeps pages mounted so tab switches keep state.

**Checked.** 6 dl-voice tests (labels, kinds, filters, facets, the real gigawatt `.vsndevts_c` fixture decodes, garbage input). Headless Chromium with a fake backend: list, hero / kind / text / length filters, reset, show more, play (time advances), error on a bad clip, expand takes, tab switch keeps state, no console errors.
**NOT checked.** Real pak01 data (event counts, hero names, whether every VO event has a clip, speed of building the index). Real MP3 playback in WebView2 (the test used a WAV tone).
**Known limits.** "Kind" is keyword guessing, so expect some "other". No language filter yet (other languages live in separate `citadel_<lang>` paks; the English caption file exists but vpkmerge found hero barks have empty captions). Hero names are codenames (`astro`, `bebop`), not display names.

**Next.**
1. User tries it on `pak01_dir.vpk`; reports odd kinds, missing heroes, slow index, or MP3 errors.
2. Then build editing: save clip as MP3 / WAV; replace a clip with the user's audio (ffmpeg or a Rust encoder to MP3 + `encode_vsnd_c` donor trick); then a VPK writer to pack the modified `.vsnd_c` (and a changed `.vsndevts_c` if needed) into a `pak##_dir.vpk` the game loads.
3. Display names for heroes from localization files; better kind rules from real event names.

---

## 2026-12-08 (later 3) - Texture bug FIXED on the real files

**CONFIRMED by user on Windows (08:31): textures and model color work.**

User attached the real files (two 2048x2048 BC7 color textures, small mask textures, the .vmat_c).
**Root cause.** The DATA block has an extra-data entry of type 4 = LZ4-packed mips: `u32 method (1=LZ4)`, `u32 size-table offset`, `u32 mip count`, then one `u32` stored size per mip at `4 + offset`. The entry's size field covers only the 12-byte head, so morphic's `decode_stored_mips` slices too short and fails with "truncated texture extra data". morphic's plain `decode` ignores the entry and runs out of bytes.
**Fix.** New `crates/dl-preview/src/texture_fix.rs`: `unpack_mips` reads the table itself, LZ4-decompresses every mip (smallest first), and rebuilds the file with raw mips. morphic then decodes that normally. Used by thumbnails/big view (`texture_to_png`) and by the model exporter (`transcode_texture`, picks the mip that fits 1024px, re-wraps as inline PNG). Added dependency `lz4_flex`.
**Checked on real files.** Both color textures decode to the right image (hero UV atlas). Small 1x1 textures still go the normal path. 19 tests + optional real-file test pass (`DL_REAL_VTEX="a.vtex_c;b.vtex_c" cargo test -p dl-preview real_game_textures -- --nocapture`).
**NOT checked.** Whole model with textures in the viewer window (needs the user's run). Zstd-packed mips (method 2) and cubemaps/volumes are not handled. No committed fixture for this case (game files are large); only the env-var test covers it.
**Next.**
1. User reruns: model should show color, Materials thumbnails should load.
2. Then judge the look: Source 2 shader is not emulated (outline mask, tint mask, rim light are just listed). If the model looks flat/odd, consider using the `g_tNormalRoughness` and AO maps.
3. Then roadmap: voicelines.

---

## 2026-12-08 (later 2) - Real error for the texture bug

User sent: `decode failed: input too short at offset 2416: needed 4194304 bytes, had 2642236; fallback also failed: malformed resource header: truncated texture extra data; texture: Bc7 2048x2048 mips=10 flags=0x0 (2644652 bytes)`.
**Facts.** BC7 2048x2048, 10 mips. Mip 0 alone is 4194304 bytes; whole chain would be ~5.6 MB; file has only 2.64 MB after the header. So the mips are packed (or partly stored elsewhere), and morphic's stored-mip reader rejects the header extra-data block (`truncated texture extra data`).
**Not yet known.** Packing method (LZ4 vs Zstd vs something else) and exact layout. Guessing further would be blind.
**Next.** Ask user to extract this one file with the tool (models/heroes_staging/astro/materials/re4_ada/material_002_color_png_2eb09528.vtex_c) and attach it. Then: hex-inspect the DATA block and extra-data table, write a reader in dl-preview (own VTEX parse), add the file as a test fixture (small, game asset: check it is OK to keep in repo, otherwise test with a synthetic copy).

---

## 2026-12-08 (later) - Same texture error after the fix

User reported the identical error again. Either the old build was still running, or the new fallback (`decode_stored_mips`) also failed and my code only showed the first error.
**What I did.** Errors now show both: original error, fallback error, and texture info (format, size, mip count, flags). Nothing else changed.
**Suspects for the fallback failing.** Zstd-compressed mips (morphic only supports LZ4), or a texture layout morphic cannot read.
**Next.** User sends the new, longer error. If Zstd: add a zstd mip reader in dl-preview (needs a raw VTEX parse, since morphic internals are private) or ask upstream morphic. If something else: fix from the texture info line.

---

## 2026-12-08 - Fix: textures "failed" (compressed mips)

**Problem.** In the viewer's Materials tab, `g_tColor` showed "failed" and the 3D model had no color.
Error from the user: `...material_002_color_png_2eb09528.vtex_c: decode failed: input too short at offset 2416: needed 4194304 bytes, had 2642236`.

**Cause.** The game stores many texture mips LZ4-compressed. morphic's plain `decode()` expects raw mip bytes, so it runs out of data (1024x1024x4 = 4194304 needed, file smaller). The model exporter hit the same error and silently skipped the texture, so the model came out untextured.

**What I did.**
- `crates/dl-preview/src/lib.rs`, `texture_to_png`: if `morphic::decode` fails, retry with `morphic::decode_stored_mips` (reads compressed mips) and use the largest mip.
- Added `transcode_texture`: if a texture does not decode normally, read it with `decode_stored_mips`, pick the largest mip that fits the size cap, re-wrap as an inline-PNG `.vtex_c`.
- Added a `Transcoding` resolver wrapper used inside `glb_from_model`, so the model exporter always receives textures it can read. This should fix the model color too.
- Texture errors now show on screen in the thumbnail (click to copy) and include the file path and byte size.

**How it was checked.** 19 dl-preview tests pass (new test: readable and garbage textures are left alone). `cargo check` on src-tauri passes.
**NOT checked.** No compressed-mip fixture exists here, so the fallback itself is untested. First real test is the user's Deadlock files.
**Known limits.** Zstd-compressed mips are rejected by morphic (LZ4 only). HDR formats (BC6H, RGBA16F) are not read by the stored-mip path. YCoCg/normal-map display tweaks are not applied on the fallback path.

**Next.**
1. User retries: open model, check Materials thumbnails and model color. Send any new error text.
2. If still gray: texture-to-material wiring (which slot morphic treats as base color) is the next suspect; add a debug line listing what the exporter embedded.
3. Then continue the roadmap below.

---

## 2026-12-07/08 - Model viewer window, animations, materials

**Request.** "Play every anim in the model, load textures/shaders, in a separate window since the preview is small."

**What I built.**
- Backend (`crates/dl-preview/src/session.rs`): `ModelSession` opens a `.vmdl_c` once and serves: summary (stats, clip list, materials), static model GLB (bind pose, no animation baked in), one clip at a time as a small skeleton-only GLB, and material info (shader name, feature flags, texture slots).
- Clip sources: clips embedded in the model, plus loose `clips/*.vnmclip_c` in the model's own folder (decoded with morphic's NM clip + skeleton readers).
- Tauri commands (`src-tauri/src/main.rs`): `model_open`, `model_glb`, `model_clip_glb`, `open_viewer_window`, `viewer_target`, `preview_texture` now takes `max_dim`. Heavy commands use `#[tauri::command(async)]`. Viewer is a second window labelled `viewer`. Closing it frees the model; closing the main window quits.
- Frontend: `src/viewer/ViewerWindow.tsx` (Animations tab with filter + transport: play/pause, scrub, speed, loop, prev/next, auto-next, bind pose; Materials tab with texture thumbnails and a big view), `src/components/ModelViewer.tsx` (three.js AnimationMixer; clip tracks bind to bones by name), `src/lib/backend.ts`, `src/types.ts`. `Preview.tsx` now shows an "Open in viewer window" button for models. three.js is lazy-loaded.

**How.** Model GLB is sent once; each clip is fetched on click (reply = u32 length + JSON info + GLB). three.js binds clip tracks to the model's bones by node name. Rendering is on demand, so an idle viewer costs no GPU.

**Checked.** 18 Rust tests (clip list, one animation per clip GLB, bone names match, bad requests error cleanly, real yamato clip fixture decodes, materials report). Headless Chromium with a mocked backend: play changes pixels, pause holds, scrub, filter, error for bad clip, materials, big texture view, zero console errors.
**NOT checked.** Real Deadlock models, loose clips on real data, real clicks in the Tauri window.

**Known limits.** "Shaders" = a list of shader name, flags, textures. It is not Source 2 shader emulation. Clips driven only by the animation graph elsewhere in the game are not listed. Additive clips play raw and look odd alone.

---

## 2026-12-08 - VFX Editor scan + preview, dl-audio crate

- `dl-vfx` crate (color scan, hue/sat/brightness/tint, recolor on a JSON tree), `vfx_scan` command, VFX Editor page (list particle files, table of colors, live preview). Saving not built (needs a KV3 writer). See `docs/changes/2026-12-08-1030-vfx-recolor-scan.md`.
- `dl-audio` crate (edit ops, decode, MP3 encode), Rust side only. See `docs/changes/2026-12-08-1000-audio-editor-crate.md`.
- VFX tab auto-imports the custom VPK's particle files (`vfx_list`). See `docs/changes/2026-12-08-1100-vfx-auto-import.md`.
- VFX Editor fix: name restored, scan reads integers, diagnostics + raw data view. See `docs/changes/2026-12-08-1130-vfx-editor-fix.md`.
- VFX Editor: hero-scoped list, live approximate preview with before/after, color wheel + hex, All-effects gallery. See `docs/changes/2026-12-08-1200-vfx-live-preview-wheel-gallery.md`.
- None of the Rust was compiled in the sandbox.

---

## Before that (earlier sessions, before the context cut-off)

- Chose Tauri 2 + React/Vite/TypeScript + Rust workspace. Referenced Quartz (RitoShark) for ideas and Deadlock Mod Manager (GPL-3.0, no code copied) for Deadlock facts. vpkmerge/morphic (MIT) is a pinned git dependency.
- `crates/dl-vpk`: VPK v1/v2 reader (dir + numbered archives, preload, CRC32), search, folder listing, safe extract. 8 tests.
- `crates/dl-preview`: `.vtex_c` to PNG, `.vmdl_c` to textured GLB.
- Tauri app: VPK Browser page (folder tree, breadcrumbs, search, multi-select extract, texture preview).
- Windows setup problems solved: Node/pnpm install, PowerShell execution policy, icons, Vite EBUSY on `src-tauri/target`, Rust must be 1.98+ (morphic uses `Option::map_or_default`).
- User confirmed on Windows: extractor and viewer work, static model preview works.
- Agreed build order: texture preview, model preview, voicelines, recolor + VFX editor, mod manager last.

## Roadmap (not started)

1. Voicelines: list, filter, play DONE (untested on real pak01). Left: save clip, replace audio, VPK writer + repack, language filter, hero display names.
2. Recolor tool (textures first, then particle colors).
3. VFX editor (`vpcf` parameters, live preview).
4. Mod manager (install, order, toggle, profiles, conflicts).

## How to run (Windows)

Rust 1.98+, Node 20+, pnpm, WebView2, VS C++ Build Tools. Then `pnpm install`, `pnpm tauri icon <square.png>` once, `pnpm tauri dev`.
Tests: `cargo test --workspace`.
