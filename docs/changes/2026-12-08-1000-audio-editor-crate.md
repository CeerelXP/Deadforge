# dl-audio: edit ops, decode, MP3 encode (Rust side only so far)

Request: "add split and trim and audio changing ... the cool stuff".

## What is in `crates/dl-audio`
- `Pcm { rate, data: Vec<Vec<f32>> }`, `Op` (serde JSON, tag `"op"`), `apply`, `apply_all`.
- Ops: trim, cut, gain, normalize, fade_in, fade_out, reverse, speed, echo, radio, trim_silence, mono.
- `split(&Pcm, at) -> (Pcm, Pcm)`, `peaks(&Pcm, n)` for the waveform, `resample`.
- `decode(bytes)`: MP3, WAV, OGG, FLAC, M4A through symphonia (replaces the ffmpeg call).
- `encode_mp3(&Pcm)`: LAME, 128 kbps. Odd sample rates go to 44.1 kHz. Levels past full scale clip.

## Not done yet
- dl-voice still calls ffmpeg (`load_as_mp3`); switching it to `dl_audio::decode`/`encode_mp3` is the next edit.
- Tauri commands and `AudioEditor.tsx` (waveform, selection, split, edit list, undo).
- Speed changes pitch with it. Pitch-preserving stretch is not implemented.

## Checked
Not compiled: the sandbox this was written in has no Rust and no network.
The numbers the DSP tests expect (echo repeats, radio band-pass, silence-trim length) were checked in Python.
Run `cargo test -p dl-audio`.
