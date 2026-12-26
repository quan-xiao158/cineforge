---
name: wan-character-swap
description: Standalone Wan2.2-Animate-14B video character replacement & motion transfer workflow on Google Colab GPUs (G4 / A100 / H100). Use whenever the user provides a reference video and a target character image and wants to replace the person in the video (preserving original background via replace mode or changing background via move mode).
---

# Wan2.2-Animate-14B Standalone Character Swap Runbook

Use this skill whenever the user provides:
1. A **reference driving video** (`.mp4` / `.mov`), and
2. A **target replacement character image** (`.png` / `.jpg` / `.webp`),
and asks to replace the character in the video while keeping original motion/expressions (and optionally keeping or replacing the background).

---

## 1. Mode Selection (`replace` vs `move`)

- **`--mode replace` (Default — Keep Original Background)**:
  - Uses **SAM2 video segmentation** (`sam2_hiera_base_plus`) + `GrowMask` + `BlockifyMask` + `DrawMaskOnImage` to erase the original person cleanly while preserving 100% of the background pixels, plus **DWPose** (body/hand pose + face) and **WanAnimate Relighting LoRA** (`strength=0.8`) to blend environment lighting onto the new character.
  - **Multi-person videos**: Automatically detects the largest central protagonist on frame 0 via remote `fasterrcnn_mobilenet_v3_large_fpn`. If the user wants a specific person in a multi-person shot, pass repeatable `--target-point x,y` (normalized `0..1` coordinates — e.g. head + torso + legs so SAM2 locks the full body rather than only a jacket) and optional `--negative-point x,y`.
- **`--mode move` (Motion Transfer / Replace Background)**:
  - Disconnects `background_video` and `character_mask`, transferring only pose + facial expressions from the reference video onto `--character`.
  - To swap both character and background cleanly, pass an image containing the target character placed in the desired new background as `--character`.

---

## 2. Standard Safe Execution Steps

1. **Inspect inputs visually first**: Use `read_file` on `--character` (and extract/check frame 0 if needed) so you know if multiple people exist or if `--start` / `--duration` trimming is helpful.
2. **Non-blocking Colab auth check**:
   ```bash
   uv run cineforge auth-status
   ```
   If exit code is `2`, stop and ask the user to run `uv run cineforge login` in their terminal.
3. **Local dry-run & point/mask pre-check (verify SAM2 lock before spending 14B diffusion time)**:
   ```bash
   # Zero-GPU local validation (also emits review/<job_id>_points_preview.png in replace mode)
   uv run cineforge char-swap \
     --video /path/to/reference.mp4 \
     --character /path/to/character.png \
     --mode replace \
     --gpu G4 --dry-run

   # Standalone local frame-0 coordinate grid + POS/NEG point overlay (zero GPU)
   uv run cineforge char-swap --job swaps/<job_id>/swap_job.json --preview-points

   # Fast Colab SAM2-only multi-frame mask pre-check (downloads zero 14B weights; add --keep-alive to reuse VM)
   uv run cineforge char-swap --job swaps/<job_id>/swap_job.json --gpu G4 --preview-mask --keep-alive
   ```
   Inspect `swaps/<job_id>/review/<job_id>_points_preview.png` and (after `--preview-mask`) `swaps/<job_id>/review/<job_id>_mask_preview.png` + `<job_id>_mask_report.json` with `read_file` to confirm SAM2 tracks the exact subject across the whole clip before running full diffusion. Inspect the printed table (resolution aligned to multiples of 16, FPS, total frames, sliding-window chunks, precision, Relighting LoRA, LightX2V turbo) and confirm with the user before provisioning Colab GPU.
4. **Execute on Colab GPU (`G4`, `A100`, or `H100`) with guaranteed auto-stop**:
   ```bash
   uv run cineforge char-swap \
     --video /path/to/reference.mp4 \
     --character /path/to/character.png \
     --mode replace \
     --gpu G4 --turbo --auto-stop
   ```
   - Supports zero-wait adoption of an already-connected Colab Web UI GPU (`G4` / `A100` / `H100`).
   - Long videos (`> 77` frames) automatically chain via native `WanAnimateToVideo` sliding-window `continue_motion` + `video_frame_offset`.
   - Use `--no-turbo` for 20-step full quality (no LightX2V LoRA), or `--quant fp8` / `--quant bf16` to force precision.
5. **Visual QC & GPU Safety Check**:
   - Inspect `swaps/<job_id>/review/<job_id>_contact.png` with `read_file` and deliver `swaps/<job_id>/final/<job_id>.mp4` plus `swaps/<job_id>/review/<job_id>_compare.mp4`.
   - Always run `uv run cineforge status` afterwards to verify zero leaked Colab GPU sessions (if any remain, run `uv run cineforge stop --all`).
6. **One-Stop Colab GPU Voice Replacement (`--voice-ref`)**:
   - By default `--keep-audio` losslessly preserves the reference video's audio.
   - When the user also provides a **voice reference clip** (`.wav`, `.mp3`, `.m4a`, `.mp4`, etc., 3–15s clean speech/singing), pass `--voice-ref /path/to/voice_ref.wav` directly to `cineforge char-swap`:
     ```bash
     uv run cineforge char-swap \
       --video /path/to/reference.mp4 \
       --character /path/to/character.png \
       --voice-ref /path/to/target_voice.wav \
       --mode replace --gpu G4 --turbo --auto-stop
     ```
   - Runs **Demucs (`htdemucs`) vocal/BGM separation + Seed-VC zero-shot voice conversion** right on the same Colab GPU VM (preserving original BGM/SFX via `--voice-keep-bg`, matching RMS loudness & timing, zero local model downloads).
   - Use `--voice-singing` for 44.1kHz F0 singing covers (default `--voice-speech` uses the 22kHz natural speaking model), `--voice-no-bg` for dry voice tracks without Demucs, and `--voice-pitch <semitones>` if pitch adjustment is desired.
