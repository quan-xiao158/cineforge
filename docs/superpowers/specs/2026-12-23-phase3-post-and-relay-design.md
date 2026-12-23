# CineForge Phase 3 Design Spec: Declarative Post Engine, Cost Estimator & Warm Relay

**Date:** 2026-12-23
**Scope:** Declarative `edit_plan.json` post-production engine (`post-init` / `post`), GPU & Volcengine cost/runtime estimator (`estimate` + `summary`/`dry-run` integration), and native warm-GPU `relay` with `caffeinate`, guaranteed cleanup, and idle timeout watchdog.

---

## 1. Goals, Non-Goals & Anti-Goals

### Goals
- Replace repetitive 700-line per-story `build_ffmpeg_cut.py` scripts with a reusable, declarative `edit_plan.json` executed by `cineforge post`.
- Surface estimated render duration, Colab Compute Units (CU), and Volcengine Seedance cost before any cloud spend (`estimate`, `summary`, `render --dry-run`).
- Productize the ad-hoc `run_seamless_relay.sh` pattern into `cineforge relay` with macOS sleep prevention (`caffeinate -i`), idempotent signal/atexit GPU cleanup, idle-timeout auto-stop for `--keep-alive`, and optional resume of `.build/resume_active_*.py` scripts.

### Non-Goals
- Real-time nonlinear video editing timeline rendering (handled by Phase 4's browser review UI reading/updating `edit_plan.json`).
- Pulling live cloud billing APIs (estimates use calibrated local constants clearly labeled as estimates).

### Anti-Goals
- Hardcoding absolute story paths or font failures on non-macOS systems.
- Re-encoding video frames unnecessarily during BGM mix or subtitle-free audio loudness normalization (`-c:v copy` where possible).
- Leaving an orphaned Colab GPU instance alive after `SIGINT`/`SIGTERM`, crash, or prolonged `--keep-alive` idle period.

---

## 2. Module Designs

### 2.1 `src/h3studio/post.py` (`cineforge post-init`, `cineforge post`)
- Schema: `EditPlan` combining `hook` (`HookSpec`), `clips` (`list[ClipEditSpec]`), `epilogue` (`EpilogueSpec`), `bgm` (`BGMSpec`), `normalize_lufs`, `burn_subtitles`, `subtitles_json`, and output filenames.
- Per-clip edits: `trim_start`, `trim_end` or `trim_tail`, pitch-preserving `speed` (chained `atempo` within `[0.5, 2.0]` per stage), `mute`, `audio_override`, `volume_db`, `fade_in_sec`, `fade_out_sec`, and clip-local `subtitles`.
- Cold-open hook: renders hook clips, optionally exports standalone hook MP4, inserts dip-to-black flashback gap (`flashback_black_sec`).
- Epilogue card: animated line-by-line fade-in + subtle upward float + golden climax glow rendered via Pillow and cloned with `tpad=stop_mode=clone` up to `duration_sec` or remaining budget for `target_total_duration_sec`.
- Subtitles: aggregates clip-local cues (offset by actual post-trim, post-speed segment durations) plus optional `subtitles_json`, exports `.srt`, and burns crisp transparent-PNG subtitles when `burn_subtitles=True`.
- BGM mixing: stereo `fltp` resampling + `asplit=2` + `sidechaincompress` dialogue ducking + fade-in/out + `amix=duration=first:normalize=0` with `-c:v copy`.

### 2.2 `src/h3studio/cost.py` (`cineforge estimate`)
- Colab GPU CU/hr rates (`T4: 2.0`, `L4: 4.8`, `G4: 5.5`, `A100: 11.8`, `H100: 18.5`).
- Base sec/frame at 20 steps (`G4: 1.9`, `L4: 2.3`, `A100: 1.1`, `H100: 0.7`, `T4: 4.0`) scaled by `steps / 20`, quantization multiplier (`bf16: 1.35`, `fp8: 1.0`, `int8: 0.92`, `auto: 1.0`), and `2.5x` penalty when `ref2va` passes `>= 4` ref images with `ref_image_size="max"`.
- Volcengine Seedance estimated RMB/sec by model preset and resolution (`480p`, `720p`, `1080p`).
- Wired into `print_storyboard_summary()` and `dry_run_storyboard()` (writing `.build/cost_estimate.json`).

### 2.3 `src/h3studio/relay.py` (`cineforge relay`)
- `CaffeinateGuard`: spawns `caffeinate -i -w <pid>` when available on macOS.
- `GpuCleanupGuard`: idempotent `atexit` + `SIGINT`/`SIGTERM` handler ensuring `stop_fn()` runs at most once when `auto_stop=True`.
- `IdleTimeoutWatchdog`: background daemon thread monitoring inactivity and calling `on_timeout()` once if exceeded.
- `run_warm_relay()`: supports `--dry-run`, resumes `.build/resume_active_*.py` scripts if enabled, and runs `render_storyboard()` inside safety guards.

---

## 3. Verification Plan

1. Unit & integration tests in `tests/test_phase3_post_and_relay.py` covering `build_atempo_chain`, full `execute_edit_plan` (hook, flashback, trim, speed, mute, fades, epilogue targeting total duration, subtitles + `.srt` + burn-in, sidechain-ducked BGM), `estimate_storyboard_cost` + `.build/cost_estimate.json`, `IdleTimeoutWatchdog`, `GpuCleanupGuard`, `run_warm_relay(..., dry_run=True)`, and CLI commands.
2. Run `uv run --no-sync pytest -q`, `cineforge estimate stories/gugugaga_postgrad/storyboard.json`, and `cineforge relay stories/gugugaga_postgrad/storyboard.json --shots shot_01 --dry-run`.
