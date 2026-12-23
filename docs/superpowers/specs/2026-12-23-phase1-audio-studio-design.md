# CineForge Phase 1 Design Spec: Audio Studio

**Date:** 2026-12-23
**Scope:** Local Voice Cloning (`voice-clone` / `dub`), Multi-Speaker Video Voice Replacement (`inspect-speakers` / `voice-swap`), Audio-First MiniMax-H3 Integration (`dialogue_audio`), and Automated Subtitles (`subtitle`).

---

## 1. Goals, Non-Goals & Anti-Goals

### Goals
- Provide a unified, offline-first local audio workflow inside `cineforge` that honors `<repo>/models/` (no silent downloads to `~/.cache/huggingface/`).
- Support zero-shot voice cloning & emotional style reuse via the existing local `models/Qwen3-TTS-12Hz-1.7B-Base-8bit` model and multi-emotion `VoiceProfile` libraries under `library/voices/<voice_id>/`.
- Support strict fidelity video voice replacement (`voice-swap`) that preserves original cadence, tone, pauses, lip-sync, and SFX/BGM — including replacing a single chosen speaker inside multi-speaker videos.
- Enable the audio-first ("先声后画") MiniMax-H3 workflow: generate/approve dialogue audio locally first, align shot durations to the `17k + 5` frame grid, wrap standalone audio as a lightweight reference MP4, and bind it into `MiniMaxH3ReferenceToVideo`.
- Provide automated subtitle generation (`.srt` + `cues.json`) with optional `<d>` script alignment and crisp Pillow transparent-PNG burn-in.

### Non-Goals
- Training/fine-tuning multi-hour personal voice models locally (future Colab option).
- Changing Volcengine Ark Seedance payload APIs for audio-driven generation (Seedance currently accepts image/video references without a standalone audio driver field).
- Downloading multi-GB neural weights during automated tests or CLI status checks.

### Anti-Goals
- Running ASR + TTS to fake `voice-swap` (would destroy original timing, tone, and lip-sync).
- Mutating saved `storyboard.json` `ref_videos` silently during dry-run/render compilation.
- Leaving silent sample-length drift between converted segments and original video frames.

---

## 2. Offline-First Local Model Layout

`resolve_models_root()` checks `CINEFORGE_MODELS_DIR` first, otherwise locates the workspace root containing `pyproject.toml` and returns `<root>/models`.
`resolve_library_root()` checks `CINEFORGE_LIBRARY_DIR` first, otherwise returns `<root>/library`.

| Key | Default Path | Purpose |
| --- | --- | --- |
| `qwen3_tts` | `models/Qwen3-TTS-12Hz-1.7B-Base-8bit/` | Zero-shot TTS voice & cadence cloning (`voice-clone`, `dub`) |
| `demucs` | `models/demucs/` | `htdemucs` vocal / accompaniment stem separation (`TORCH_HOME`) |
| `seed_vc` | `models/seed-vc/` | Zero-shot STS timbre conversion (`voice-swap`, honors `SEED_VC_DIR`) |
| `whisper` | `models/whisper/` | Local `faster-whisper` ASR (`download_root`) |
| `speaker_embed` | `models/speaker-embed/` | Optional neural speaker embedding cache (fallback: pure-NumPy `SpectralSpeakerEmbedder`) |

Optional dependency extras in `pyproject.toml`:
- `audio-tts`: `mlx-audio>=0.2.0`, `soundfile>=0.12`
- `audio-vc`: `demucs>=4.0`, `faster-whisper>=1.1`, `soundfile>=0.12`, `scipy>=1.13`, `torch>=2.3`, `torchaudio>=2.3`
- Base dependency: `numpy>=1.26` (powers deterministic VAD, spectral speaker clustering, Hann crossfade, and RMS loudness matching).

---

## 3. Multi-Emotion Voice Profile Schema

Stored at `library/voices/<voice_id>/voice.json` with samples under `library/voices/<voice_id>/samples/`:

```json
{
  "voice_id": "gugugaga",
  "name": "咕咕嘎嘎",
  "description": "温暖萌感童声",
  "default_emotion": "warm",
  "samples": {
    "warm": {
      "audio": "samples/warm.wav",
      "ref_text": "早上六点啦",
      "language": "zh",
      "notes": "清晨元气语气"
    }
  }
}
```

`register_voice_profile` copies source audio into `samples/<emotion>.<ext>` and merges into existing `voice.json` so previously registered emotions are preserved.

---

## 4. Module Designs

### 4.1 `media.py` Extensions
- `probe_audio_duration(audio_path)`: returns exact duration via `ffprobe` for audio or video containers.
- `extract_audio_wav(media_path, output_wav, sample_rate=44100, channels=2)`: extracts uncompressed `pcm_s16le` WAV.
- `mux_audio_lossless(video_path, audio_path, output_mp4, audio_bitrate="192k")`: replaces audio stream with `-c:v copy` video passthrough.
- `wrap_audio_to_ref_mp4(audio_path, output_mp4, width=256, height=256, fps=24)`: encodes a compact black-canvas MP4 matching exact audio duration so MiniMax-H3 `LoadVideo -> GetVideoComponents -> ref_video_audios` ingests standalone `.wav/.mp3/.m4a/.flac`.

### 4.2 `audio_studio.py` (`voice-clone` & `dub`)
- Pure NumPy+`wave` PCM helpers (`read_wav_float32`, `write_wav_float32`, `measure_rms_db`, `match_rms_loudness` with peak-safe soft limiting).
- `TTSEngine` protocol + `Qwen3MLXTTSEngine` loading strictly from local `models/Qwen3-TTS-12Hz-1.7B-Base-8bit` (lazy imports `mlx_audio`).
- `clone_voice_line`: resolves `voice_id`/`emotion` or direct `--ref`, converts non-WAV reference clips to 24kHz mono WAV via FFmpeg, synthesizes line, normalizes RMS loudness.
- `dub_video_clip`: accepts pre-generated WAV or synthesizes via `clone_voice_line`, optionally separates and preserves original `no_vocals` accompaniment via `VocalSeparator`, matches RMS loudness, pads/trims to video duration with optional offset, and muxes losslessly.

### 4.3 `voice_swap.py` (`inspect-speakers` & `voice-swap`)
4-stage pipeline with pluggable `VocalSeparator`, `SpeakerEmbedder`, and `VoiceConverter` protocols:
1. **Extract & Separate**: extract WAV → `DemucsSeparator` (`htdemucs --two-stems=vocals`, `TORCH_HOME=models/demucs`) or `PassThroughSeparator`.
2. **VAD & Speaker Selection**:
   - Pure-NumPy RMS VAD (`detect_speech_segments`) with hangover and padding.
   - `SpectralSpeakerEmbedder`: L2-normalized autocorrelation pitch statistics + 24 log-band filterbank profile + spectral centroid/rolloff/flatness.
   - Average-linkage agglomerative cosine clustering (`cluster_speakers`) ordering clusters by earliest appearance (`speaker_0`, `speaker_1`, ...) and exporting audition WAV previews.
   - Supports three target modes: `--speaker speaker_N | all`, `--match-source sample.wav`, or explicit `--segments "0.5-3.2, 5.8-8.4"`.
3. **STS Voice Conversion**: `SeedVCConverter` targeting `models/seed-vc/` (`mps`/`cuda`/`cpu`), preserving timing, tone, and pitch (`--pitch-shift auto|int`).
4. **Sample-Exact Stitch & Lossless Mux**:
   - Resample/channel-match each converted segment, trim/pad to exact `end_idx - start_idx` sample count (zero lip-sync drift).
   - RMS loudness match to original segment, blend with Hann crossfade (`fade_ms=30`).
   - Remix with untouched original `no_vocals` accompaniment and soft peak protection, then mux with `-c:v copy`.

### 4.4 Audio-First MiniMax-H3 (`models.py` & `pipeline.py`)
- New `Shot` fields:
  - `dialogue_audio: Optional[str] = None` (requires `mode="ref2va"`)
  - `dialogue_audio_mode: Literal["reuse", "reference"] = "reuse"`
  - `auto_fit_duration: bool = False`
- `validate_assets()` accepts `dialogue_audio` as a valid `ref2va` input, checks existence, and warns if audio exceeds the `17k + 5` snapped duration unless `auto_fit_duration=True`.
- `dry_run_storyboard()` and `render_storyboard()` wrap standalone audio via `wrap_audio_to_ref_mp4`, append it to `remote_inputs["ref_videos"]`, and build the ComfyUI graph from a shallow runtime copy with `use_ref_video_audio=True` (and extended `duration_sec` when `auto_fit_duration=True`), leaving `storyboard.json` untouched.
- `sync-audio-durations` reports and optionally writes aligned `duration_sec` values into `storyboard.json`.

### 4.5 `subtitles.py` (`subtitle`)
- `Transcriber` protocol + `FasterWhisperTranscriber` (`download_root=models/whisper`).
- `extract_dialogue_lines_from_prompt()` pulls canonical `<d>[Lang] ...</d>` lines.
- `align_cues_with_script()` snaps ASR cues to script lines to eliminate homophone errors while keeping exact timestamps.
- `format_srt()`, `write_srt()`, `write_cues_json()`, `load_cues_json()`.
- `render_subtitle_png()` + `burn_subtitles_video()` overlay crisp outlined/shadowed RGBA PNGs with `-c:a copy`.

---

## 5. Verification Plan

1. Unit & integration tests in `tests/test_audio_studio.py` covering model path resolution, multi-emotion profile CRUD, real FFmpeg helpers, pure-NumPy VAD/clustering/matching/stitching, end-to-end `swap_video_voice`, `clone_voice_line`, `dub_video_clip`, `dialogue_audio` validation & H3 graph wiring, `sync_audio_durations`, subtitle alignment/SRT/burn-in, and CLI commands via `CliRunner`.
2. Full suite check: `uv sync && uv run pytest -q && uv run cineforge voice-list && uv run cineforge --help`.
