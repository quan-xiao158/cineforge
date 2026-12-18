---
name: volcengine-ark-video
description: Direct and render videos via Volcengine Ark (火山方舟) API using Seedance (doubao-seedance-2-5, 2-5-flash, 2-0, 1-5-pro, 1-0-pro, or custom ep-xxxx endpoints) and Seedream (doubao-seedream-5-5) keyframe generation. Use whenever the user wants to use Volcengine credits/API instead of or alongside Colab MiniMax-H3 GPUs.
---

# Volcengine Ark (火山方舟) Seedance & Seedream Runbook

Use this skill when generating keyframes or video shots via the user's Volcengine Ark (`ARK_API_KEY`) credits.

---

## 1. Choosing Between `volcengine` (API) and `colab_h3` (Colab GPU)

- **Use `backend: "volcengine"` when**:
  - The user asks to use **Seedance** / **火山引擎** / **火山方舟** / **API 额度**, OR wants instant API startup without waiting for a Colab GPU VM + 42GB weight download.
  - High-resolution (`1080p`), longer single-shot durations (up to `30s` on Seedance 2.5), or **Seedream 5.5** 2D keyframe synthesis is desired.
- **Use `backend: "colab_h3"` when**:
  - The user wants to use their **Google AI Ultra Colab Compute Units (CU)** instead of Volcengine credits, OR needs pixel-accurate **3D Blender Depth ControlNet** (`MiniMaxH3FunControlNetApply`), OR needs to render realistic human faces from local images without Volcengine's `asset://` portrait library restriction.
- **Mix both in one `storyboard.json`**:
  - Set a default `"backend"` at the storyboard root, and override `"backend": "colab_h3"` or `"backend": "volcengine"` on individual shots! `chain_from_previous: true` works across backends seamlessly via local `ffmpeg` last-frame extraction.

---

## 2. Preflight & Model Selection

1. Check `.env` / environment readiness without spending any credits:
   ```bash
   uv run cineforge volc-status
   uv run cineforge models
   ```
   If `volc-status` exits with code `2`, ask the user to put `ARK_API_KEY=...` in `.env` (refer to `.env.example`).
2. Available video aliases (or pass any literal Model ID / `ep-xxxx` Endpoint ID in `volc_model` / `--volc-model`):
   - `seedance-2.5` (`doubao-seedance-2-5-260628`): Flagship, native audio, first/last frames, multi-image/video omni-reference, 4–30s.
   - `seedance-2.5-flash` (`doubao-seedance-2-5-flash-261115`): Fast, cost-effective, native audio + multi-reference.
   - `seedance-2.0` (`doubao-seedance-2-0-260128`): Native audio + 4–15s.
   - `seedance-1.5-pro` (`doubao-seedance-1-5-pro-251215`): Native audio + first/last frames.
   - `seedance-1.0-pro` (`doubao-seedance-1-0-pro-250528`): Silent 1080p T2V / first+last frames.

---

## 3. Volcengine Ark Prompt & Payload Rules

- **Prompts (Seedance 2.5 Four-Layer Structure)**: Unlike `colab_h3`, Seedance works best with clear natural **Chinese or English** prose organized into four concise layers:
  1. **Reference role map & exclusions**: Explicitly bind `@图片1` / `图1` to identity, `图2` to environment, etc., and state what must *not* leak (e.g., `"不保留白模材质或辅助线"`).
  2. **One-line overview**: Subject + location + core beat + camera concept.
  3. **Causal progression**: Order beats as `initial state → trigger → decisive change → response → visible endpoint` (include exact timestamps for multi-beat 10–30s shots).
  4. **Global lock**: Repeat only non-negotiable invariants at the end (character identity, wardrobe, lighting direction, sound policy, and `"全程无字幕、无水印"`).
- **First/Last Frame Rule (`mode: "fl2va"`)**:
  - Volcengine Ark supports `first_frame` alone OR `first_frame` + `last_frame`. It does **NOT** allow `last_frame` alone without `first_frame` (use `chain_from_previous: true` or supply `first_frame`).
  - `first_frame`/`last_frame` cannot be mixed with `ref_images` in the same request (`h3studio` enforces this cleanly via `mode: "fl2va"` vs `mode: "ref2va"`).
- **Reference Mode (`mode: "ref2va"`)**:
  - Local PNG/JPG/WEBP images in `ref_images` are automatically base64-encoded as `data:image/<fmt>;base64,...` (`role: "reference_image"`). Refer to them naturally in the prompt (e.g., `图1中的橘猫角色在图2的霓虹天台落地...`).
  - **Local Blender `.mp4` previs videos**: Volcengine Ark `video_url` only accepts `https://...` or `asset://...`.
    - If `VOLC_TOS_BUCKET` + `VOLC_ACCESS_KEY` + `VOLC_SECRET_KEY` are configured in `.env`, `h3studio` uploads the `.mp4` to TOS and passes a 24h presigned URL as `role: "reference_video"`.
    - Otherwise (default `volc_local_video_fallback: "keyframes"`), `h3studio` automatically extracts 3 keyframes (start, middle, end — preferring `*_shaded.mp4` over `*_depth.mp4`) and sends them as `role: "reference_image"`.
  - **Real Human Face Restriction**: Seedance 2.0/2.5 rejects direct base64/public URLs containing real human faces unless uploaded to Volcengine's private asset library (`asset://<ASSET_ID>`). For local photos of real people without an `asset://` ID, route that shot to `backend: "colab_h3"`.
- **Seedream Keyframe Generation**:
  ```bash
  uv run cineforge generate-keyframe --provider volcengine --model seedream-5.5 --prompt "..." --out stories/<story_id>/keyframes/shot_01_first.png
  ```
