# Replace voicelines and pack a VPK for the game

Date: 2026-12-08, about 09:30 Cairo.

## What you can do now
1. Voicelines page: click a line's name to open it. Each take has **Replace…**, **Undo** and **Save mp3**.
2. **Replace…** takes your sound file. MP3 is used as is. WAV, OGG, FLAC, M4A and others are converted with `ffmpeg` (must be installed and on PATH; without it only MP3 works).
3. The line gets a `replaced` tag. Press play to hear your version.
4. **Pack for the game** (left panel): **Pack VPK…** writes one `*_dir.vpk`. The name must end with `_dir.vpk` (default `pak99_dir.vpk`).
   - Default: your opened mod's files plus the voice edits (edits win).
   - "only my voice edits": a small VPK with just the replaced clips, to stack with your model mod.
5. Copy the file into Deadlock's `game/citadel/addons` folder (the folder the vpkmerge project documents for addon VPKs) and start the game.

Replacements live in memory until packed. Opening another VPK clears them.

## How it works
- A `.vsnd_c` is a Source 2 resource with an MP3 appended. The clip you replace is used as a template: its header, dependency info and loop flag stay, and only rate, channels, sample count, duration and stream size are rewritten (`morphic::encode_vsnd_c`, from the pinned vpkmerge dependency). Then your MP3 is appended.
- `crates/dl-voice/src/audio.rs`: own MP3 reader (MPEG 1/2/2.5 Layer III). It finds the audio frames, drops ID3 tags, counts samples and duration. Random bytes and WAV files are rejected. `load_as_mp3` runs `ffmpeg` (libmp3lame, 44.1 kHz) when the file is not MP3. `mint_clip` builds the new `.vsnd_c`.
- `crates/dl-vpk/src/writer.rs`: `write_vpk` builds a VPK v2 with all data inside the `_dir.vpk` (no numbered archives), with CRC32 per file. Paths that could escape the VPK (`..`, absolute, backslash, drive) are refused.
- `src-tauri/src/main.rs` new commands: `voice_replace`, `voice_revert`, `voice_edits`, `voice_save_clip`, `pack_vpk`. `voice_audio` plays the replacement when there is one. `pack_vpk` refuses to overwrite the opened VPK, then re-opens the packed file and checks every file's CRC before saying it worked.
- `src/pages/Voicelines.tsx`: the buttons, `replaced` tags, status line and the pack panel.

## Checked
- `dl-vpk`: 14 tests pass. New: write then read back every file with CRC, duplicate path handling, escaping paths refused.
- `dl-voice` (against a stand-in for morphic, since this sandbox has Rust 1.97 and morphic needs 1.98): MP3 parsing with tags, MPEG2 mono, non-MP3 rejection, and a real ffmpeg WAV to MP3 conversion all pass.
- `tsc` clean and `vite build` succeeds.

## Not checked
- `src-tauri` is not compiled here. If `cargo` reports an error, send it to me.
- Minting a `.vsnd_c` with real morphic was not run (no real clip file here). Tell me if the replaced line will not play in the app.
- Not tested in the game. I have not confirmed that the game accepts the packed file. If the game ignores it, tell me what you see and I will check the addon setup.
- Volume, trimming and cropping are not included.
