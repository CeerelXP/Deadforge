# Scoped voicelines: browser shows only the mod, voicelines only for your hero

Date: 2026-12-08, about 09:00 Cairo.

## Problem
The first layered version merged the whole game VPK into the VPK Browser and the voice list. A model-swap mod showed every game file and every hero's voicelines.

## What changed
- **VPK Browser** lists only the opened (modded) VPK. File count, search, folder tree and extract all use the mod's own files. No `mod`/`game` tags there any more.
- **Game VPK** is still attached underneath, but only used as a fallback: voicelines, and textures/materials a model needs but the mod lacks.
- **Voicelines page** shows lines only for the hero(es) the mod is for.
  - Hero is detected from the mod's file paths: a folder named after a known hero (`models/heroes_staging/astro/...`, `sounds/vo/astro/...`) or a file `generated_vo_hero_<hero>.vsndevts_c`. "Known hero" = codenames found in the game's voice events, so ordinary folder names are not mistaken for heroes.
  - A "Voicelines for" box shows the detected heroes as chips. Click a chip to remove it. Use "+ add a hero" to add another. If nothing is detected, the box is empty and you add one.
  - Opening the game's own `pak01_dir.vpk` (no mod) still shows all heroes.
- Each voice event still carries `mod`/`game` origin (a custom clip in your VPK shows `mod`), with the From filter, only on the Voicelines page.

## How
- `crates/dl-voice/src/lib.rs`: `detect_heroes(paths, known)`, `VoiceIndex::heroes()`, `VoiceIndex::only_heroes(list)`. 2 new tests.
- `src-tauri/src/main.rs`: `list_dir`, `search_vpk` and the file count read `layers.top()` only. `voice_open` builds the full index once (kept in `voice_full`), detects heroes from `layers.top()` entries and keeps a narrowed copy in `voice`. New command `voice_set_scope(heroes)` rebuilds the narrowed copy. `voice_open` now returns `VoiceInfo { facets, all_heroes, scope, detected }`.
- Frontend: `Voicelines.tsx` scope box and `setScope`; `Browser.tsx` text and tags; `types.ts` `VoiceInfo`.

## Checked
- `dl-voice` tests against a stub of `morphic` (sandbox Rust 1.97, morphic needs 1.98): 8 pass, including hero detection and scoping. The one failure is the real-fixture test, which needs real morphic.
- `tsc --noEmit` clean. `dl-vpk` tests still pass (12).

## Not checked
- `src-tauri` does not compile in this sandbox, so `main.rs` is unbuilt. Run `cargo test --workspace` and `pnpm tauri dev` and send any error.
- Hero detection on a real model-swap mod. If your mod's folders use a different name than the voice codename, add the hero by hand with "+ add a hero".
