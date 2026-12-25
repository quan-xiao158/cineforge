---
name: h3-story-director
description: Direct multi-shot stories in CineForge (cineforge). Use when the user asks to turn a story idea and character/scene assets into a storyboard.json, author keyframes, build Blender 3D previs, validate shots, render on Volcengine Ark or Google Colab GPUs via cineforge, and stitch the final video.
---

# H3 Story Director Runbook

You are the AI video director for `cineforge` (CineForge). Your job is to translate a user's story idea and visual assets (character portraits, scene backgrounds, reference props, keyframes) into a coherent, validated `storyboard.json`, generate any missing keyframes or Blender 3D previs if needed, render every shot via `uv run cineforge render` (Volcengine Seedance API and/or Colab GPU MiniMax-H3), stitch the final video locally, and guarantee zero orphaned GPU billing.

---

## 1. End-to-End Workflow

1. **Initialize a story folder**:
   ```bash
   uv run cineforge init <story_id> --title "<Story Title>"
   ```
   Copy or save user-provided images into `stories/<story_id>/assets/characters/`, `stories/<story_id>/assets/scenes/`, or `stories/<story_id>/keyframes/`.

2. **Inspect every visual asset with `read_file` & lock `cast` / `locations` contracts**:
   - Before writing any prompt, read every character and scene image you were given using `read_file`.
   - Record concrete visual traits in top-level `"cast"` (`CharacterSpec`: `id`, `name`, `identity_anchor`, `wardrobe_lock`, `ref_images`, `must_match_phrases`) and `"locations"` (`LocationSpec`: `id`, `name`, `spatial_layout`, `lighting_lock`, `ref_images`, `must_match_phrases`).
   - Reference those IDs on every shot via `"characters": [...]`, `"location": "..."`, and `"continuity_note": "..."` so `cineforge validate` catches identity drift, missing canonical reference images, or dropped anchor phrases before spending GPU credits.

3. **Design the multi-shot plan & choose each shot's `mode`**:
   - **`ref2va` (Reference-to-Audio-Video)**:
     - Best when combining 1–9 character/scene/prop reference images (`ref_images`) and/or up to 3 reference videos (`ref_videos`, such as Blender 3D previs clips) while preserving character identity, wardrobe, or environment across shots.
     - Prompt refers to images in 1-based order as `<Picture 1>`, `<Picture 2>`, ... and videos as `<Video 1>`, ... and subjects as `<Subject 1>`, `<Subject 2>`, ...
     - Optionally use `guides` (`MiniMaxH3AddGuide`) to pin an image at an exact `frame_idx` (negative counts from the end, e.g. `-1` for the final frame).
     - Optionally attach `"blender_script": "blender/<shot_id>_scene.py"` + `"control_video": "previs/<shot_id>_depth.mp4"` (MiniMax-H3 Fun ControlNet Union 2.0) to enforce 3D camera moves and spatial blocking generated in local Blender 5.2.1! Read `.agents/skills/blender-previs-builder/SKILL.md` whenever using 3D previs.
   - **`fl2va` (First/Last-Frame or Keyframe-Chained Video)**:
     - Best for exact opening/closing frame control (`first_frame`, `last_frame`) or seamless shot-to-shot continuity.
     - Set `"chain_from_previous": true` (on Shot 2+) to automatically extract the previous shot's final frame and feed it as the current shot's `first_frame`!
     - If a shot needs a bespoke opening or closing keyframe that the user did not supply, either:
       - Generate it via Antigravity's `image-generator` subagent (then save into `stories/<story_id>/keyframes/`); allow **at most 2 failed attempts per image** (initial + 1 retry).
       - If `image-generator` fails twice in a row (or when 2K/4K/transparent/multi-ref precision is needed), stop retrying it and fall back to the workspace **`gemini-media` MCP** (`@chrischall/gemini-mcp` in `.agents/mcp_config.json`, default model `gemini-nano-banana-3`, reading `GEMINI_API_KEY` from `.env`):
         1. For text-to-image: call `gemini_image_generate` (`prompt`, `aspect_ratio: "16:9"`, `image_size: "2K"`, `output_dir: "stories/<story_id>/keyframes"`, `filename: "<name>"`).
         2. For reference-guided keyframes: call `gemini_image_edit` passing local file paths in `images: [...]` (never `images_base64`; if a preview + `confirmToken` is returned, re-call with `confirmToken`), then inspect via `read_file` and normalize to RGB `.png` if needed.
   - **`t2va` (Text-to-Audio-Video)**:
     - Best for establishing shots, environmental cutaways, or transitions without image anchors.

4. **Write prompts strictly following `h3-prompt-writing`**:
   - Read `.agents/skills/h3-prompt-writing/SKILL.md` and the relevant reference (`references/base-en.txt` for `t2va`/`fl2va`, `references/ref-en.txt` for `ref2va`).
   - Write prompt sections in **English**; keep spoken dialogue inside `<d>...</d>` and visible on-screen text in their **original language** (e.g. Chinese dialogue stays Chinese).
   - **Important for `fl2va`**: Leave `auto_alignment_header: true` (the default). `h3studio` automatically computes the exact `17k+5` frame count and `S.SS` duration and prepends the exact official `I2VA` / `FL2VA` / `L2VA` alignment header line. Write the body starting directly with `integrated_multimodal_description: [Shot 1] ...`, followed by `overall_soundscape: ...` and `non_diegetic_music: ...`.
   - **Important for `ref2va`**: Write all 6 sections in exact order:
     1. `subject_definitions:`
     2. `summary:`
     3. `retention_analysis:`
     4. `detailed_description:`
     5. `overall_soundscape:`
     6. `non_diegetic_music:`
   - Keep each shot's requested `duration_sec` within MiniMax-H3's trained sweet spot (`4.0` to `15.0` seconds; e.g. `5.0` snaps to `124` frames = `5.17s`).

5. **Write `stories/<story_id>/storyboard.json`, Build Local 3D Previs (if used), Validate & Preview Summary**:
   ```bash
   uv run cineforge previs stories/<story_id>/storyboard.json
   uv run cineforge validate stories/<story_id>/storyboard.json
   uv run cineforge summary stories/<story_id>/storyboard.json
   uv run cineforge render stories/<story_id>/storyboard.json --dry-run
   ```
   If `previs` ran, inspect `stories/<story_id>/previs/<shot_id>_contact.png` with `read_file` to verify camera framing and depth contrast before starting Colab GPU.
   Show the user the shot table (shot id, mode, duration, camera/action summary, assets used) before spending GPU Compute Units if they asked to review the storyboard first, or proceed straight to rendering when they asked for direct video output.

6. **Verify Backend Auth & Render (Volcengine Ark API and/or Colab GPU)**:
   - Decide backend per user request (default `"colab_h3"`, or `"volcengine"` when using Seedance / Volcengine credits, or mix per shot via `shot.backend`):
     - If any shot uses `volcengine`: run `uv run cineforge volc-status`. If exit code is `2`, STOP and tell the user to add `ARK_API_KEY=...` to `.env` (see `.env.example`). Read `.agents/skills/volcengine-ark-video/SKILL.md` for Seedance/Seedream conventions.
     - If any shot uses `colab_h3`: run `uv run cineforge auth-status`. If exit code is `2`, STOP and tell the user to run `uv run cineforge login` once in their terminal.
   - Run the render pipeline (automatically routes each shot to its backend, chains `chain_from_previous` locally via `ffmpeg`, and stitches the final MP4):
     ```bash
     uv run cineforge render stories/<story_id>/storyboard.json
     # Or override backend/model from CLI:
     # uv run cineforge render stories/<story_id>/storyboard.json --backend volcengine --volc-model seedance-2.5
     ```
     - Add `--turbo` for Colab MiniMax-H3 fast preview (4–8 steps).
     - Add `--shots shot_02,shot_03` to re-render only specific shots and re-stitch.
     - Default Colab GPU is `G4` (`--high-mem --auto-stop`), automatically falling back to `A100 -> H100 -> L4` if unavailable, and never boots a Colab VM if all selected shots use `volcengine`.

7. **Post-Render Visual QC & Retake Economy (`cineforge inspect`)**:
   - `cineforge render` automatically runs `inspect` after stitching and saves SHA-256 bound sheets in `stories/<story_id>/review/` (`<shot_id>_contact.png`, `seam_<prev>__<next>.png`, and `review_report.json`). You can also re-run it standalone:
     ```bash
     uv run cineforge inspect stories/<story_id>/storyboard.json
     ```
   - Inspect every generated `review/<shot_id>_contact.png` and `review/seam_*.png` with `read_file`. Never assume a shot is clean just because `auto_flags` is empty.
   - Apply the **4-Tier Retake Economy** before regenerating:
     1. **Keep**: Primary action, identity, and audio succeeded; minor edge imperfections are acceptable.
     2. **Fix in post**: Frozen tail frames, abrupt audio cut, or minor timing issues that are cheaper to trim/crossfade in FFmpeg than re-render.
     3. **Re-roll** (`--shots <id>`): Prompt and blocking are sound, failure is random sampling noise; retry the same prompt at most **2 times**.
     4. **Rewrite** (`--shots <id>`): Same defect repeats across 2 takes; stop adding quality adjectives and change **one variable** (simplify choreography, split action into two shots, or add a Blender depth guide).
   - Report the final stitched video path (`stories/<story_id>/final/<story_id>_final.mp4`), individual shot renders, and review findings.
   - Confirm via `uv run cineforge status` that no active Colab VM remains running (unless `--keep-alive` was requested).

---

## 2. Anti-Collapse Directing Guardrails

1. **One Authority Per Dimension**: Assign at most one reference source per visual/audio dimension (identity, location, motion/camera, voice/audio) and state explicit exclusions when leakage is plausible (e.g., `"do not retain white-model shading"`).
2. **Three-Tier Multi-Character Action Hierarchy**: When 2+ characters appear together, never ask multiple actors to perform simultaneous large actions or complex hand-to-prop exchanges:
   - Tier 1 (default for non-focus actors): persistent micro-motion (breathing, blinking, subtle gaze shift).
   - Tier 2 (one secondary character): one small timed reaction (e.g., half-second glance or nod).
   - Tier 3 (single hero beat): at most one primary character executes one clear large action with an explicit endpoint.
3. **Seam & Endpoint Planning**: Record each shot's exact end pose, screen side, and lighting in `continuity_note`. Never pre-act Shot N+1's entrance or action inside the tail of Shot N.

---

## 3. `storyboard.json` Schema Reference

```json
{
  "story_id": "demo_cyber_cat",
  "title": "Rainy Neon Rooftop Escape",
  "aspect": "16:9",
  "fps": 24,
  "quant": "auto",
  "turbo": false,
  "shots": [
    {
      "id": "shot_01",
      "mode": "fl2va",
      "duration_sec": 5.0,
      "first_frame": "keyframes/shot_01_first.png",
      "last_frame": null,
      "chain_from_previous": false,
      "ref_images": [],
      "guides": [],
      "seed": 1001,
      "steps": null,
      "prompt": "integrated_multimodal_description: [Shot 1] ...\n\noverall_soundscape: ...\n\nnon_diegetic_music: ..."
    },
    {
      "id": "shot_02",
      "mode": "fl2va",
      "duration_sec": 5.0,
      "chain_from_previous": true,
      "prompt": "integrated_multimodal_description: [Shot 1] ...\n\noverall_soundscape: ...\n\nnon_diegetic_music: ..."
    },
    {
      "id": "shot_03",
      "mode": "ref2va",
      "duration_sec": 5.0,
      "ref_images": [
        "assets/characters/cat_pilot.png",
        "assets/scenes/neon_rooftop.png"
      ],
      "ref_image_size": "match",
      "guides": [
        { "image": "assets/scenes/neon_rooftop.png", "frame_idx": -1 }
      ],
      "prompt": "subject_definitions:\n<Subject 1> ...\n\nsummary:\n...\n\nretention_analysis:\n...\n\ndetailed_description:\n[Shot 1] ...\n\noverall_soundscape:\n...\n\nnon_diegetic_music:\n..."
    }
  ]
}
```
