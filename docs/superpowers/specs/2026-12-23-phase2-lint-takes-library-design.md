# CineForge Phase 2 Design Spec: Storyboard Linter, Takes Version Pool & IP Library

**Date:** 2026-12-23
**Scope:** Static Anti-Artifact Linter (`lint`), Non-Destructive Takes Pool (`takes` / `pick` + comparison contact sheets), Cross-Story IP Asset Library (`library-list` / `library-register` / `init --ip`), and Lossless Image Ingest (`ingest`).

---

## 1. Goals, Non-Goals & Anti-Goals

### Goals
- Catch known MiniMax-H3 prompt pitfalls statically in <1 second before spending GPU Compute Units (`lint`).
- Guarantee reshoots never overwrite previous renders by snapshotting and versioning every shot render under `renders/takes/<shot_id>/take_NNN.mp4` with SHA-256 provenance and instant switching (`takes`, `pick`).
- Centralize reusable IP characters, wardrobe variants, locations, and universal outro clips under `library/ips/<ip_id>/` so new stories inherit verified assets with `cineforge init <story_id> --ip <ip_id>`.
- Normalize incoming user images (`.jpg/.jpeg/.webp/.bmp/.tif/.tiff`/RGBA `.png`) into EXIF-corrected standard RGB `.png` files under `stories/<story_id>/assets/<category>/` with hash manifests and low-res warnings.

### Non-Goals
- Mutating or auto-rewriting user prompts during `lint` (linter only reports issues and concrete suggestions).
- Managing remote cloud object storage for the IP library (stays local under `library/`).

### Anti-Goals
- Triggering false-positive negative-phrase warnings on spoken dialogue inside `<d>...</d>` or on the official H3 voiceover lock phrase `while his/her lips remain completely closed.`.
- Throwing `shutil.SameFileError` when archiving an in-place render `renders/shot_XX.mp4`.

---

## 2. Module Designs

### 2.1 `src/h3studio/linter.py` (`cineforge lint`)
Checks 10 deterministic rules per shot:
1. `H3_NEGATIVE_PHRASE` (`warning`, `colab_h3`): scans non-dialogue text (excluding `lips remain completely closed`) for negative directives (`never look at camera`, `never looks`, `without crumpling`, `no messy`, `no crying`, `do not look`, `don't look`, `zero mouth movement`, `avoid looking`, `not looking at camera`).
2. `H3_FANTASY_EYE_TRIGGER` (`warning`, `colab_h3`): scans non-dialogue text for `starlight`, `sparkle like stars`, `shining eyes`, `glowing eyes`, `glowing pupils`, `starry eyes`.
3. `H3_DIALOGUE_PUNCTUATION` (`error`): scans inside `<d>...</d>` blocks for `...`, `……`, `~`, `～`, or emoji codepoints.
4. `H3_MULTI_SHOT_STATIC_CONFLICT` (`error`, `colab_h3`): flags `[Shot 2]`+ combined with `completely locked static shot`, `single continuous take`, `one-take`, or `zero camera cuts`.
5. `H3_REF_SIZE_PERF` (`warning`, `colab_h3` `ref2va`): flags `len(ref_images) >= 4` with `ref_image_size == "max"`.
6. `H3_STATIC_CAMERA_WALKIN` (`warning`, `colab_h3`): flags forward tracking phrases combined with depth walk-in/walk-away motion.
7. `H3_VOICEOVER_LIP_LOCK` (`warning`, `colab_h3`): flags `says in an off-screen voiceover` missing `lips remain completely closed`.
8. `H3_PANEL_INDEX_HINT` (`info`, `colab_h3` `ref2va`): flags wide multi-panel reference sheets (`width/height >= 1.65`) when prompt lacks panel position keywords.
9. `H3_MISSING_CONTINUITY_NOTE` (`info`): when `len(shots) > 1`, flags empty `continuity_note`.
10. `H3_AUDIO_TRUNCATION_RISK` (`error`): when `dialogue_audio` exists and `not auto_fit_duration`, flags when audio exceeds the `17k + 5` snapped shot duration.

### 2.2 `src/h3studio/takes.py` (`cineforge takes`, `cineforge pick`)
- Manifest path: `renders/takes/takes_manifest.json`.
- Archive layout: `renders/takes/<shot_id>/take_001.mp4`, `take_002.mp4`, ...
- `snapshot_existing_take_if_untracked()` runs right before `render_storyboard()` overwrites `renders/<shot_id>.mp4`, preserving any legacy render whose SHA-256 is not yet tracked.
- `record_shot_take()` archives the newly produced render, records `sha256`, `prompt_hash`, probe metadata, backend/model/seed, updates `active_take`, and syncs `renders/<shot_id>.mp4`.
- `pick_shot_take()` restores any previous take back into `renders/<shot_id>.mp4` cleanly.
- `build_takes_compare_sheet()` composes a horizontal frame-strip row per take into `review/<shot_id>_takes_compare.png`.

### 2.3 `src/h3studio/library.py` (`library-list`, `library-register`, `ingest`, `init --ip`)
- Catalog path: `library/catalog.json`; assets under `library/ips/<ip_id>/{characters,locations,outros,assets}/`.
- `register_ip_asset()` copies asset files and merges entries into `IPPackSpec` without clobbering existing items.
- `apply_ip_to_story()` copies assets into `story_dir/assets/` and merges `cast`/`locations` into `storyboard.json` idempotently.
- `ingest_assets()` applies `ImageOps.exif_transpose()`, converts to RGB `.png` (compositing transparency onto a neutral `#181A20` backdrop), optionally caps `max_side`, flags `min(w, h) < 512`, and updates `story_dir/assets/ingest_manifest.json`.

---

## 3. Verification Plan

1. Unit & CLI tests in `tests/test_phase2_lint_takes_library.py` covering all 10 lint rules + false-positive guards, take snapshot/record/pick/compare flows, IP library register + `init --ip` validation, image ingest normalization + manifest, and `CliRunner` smoke tests.
2. Run `uv run --no-sync pytest -q`, `uv run --no-sync cineforge lint stories/gugugaga_postgrad/storyboard.json`, `uv run --no-sync cineforge library-list`, and `uv run --no-sync cineforge --help`.
