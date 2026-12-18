---
name: blender-previs-builder
description: Build 3D previs scenes, character proxy blocking, and camera animations in local headless Blender 5.2.1 (`import h3previs as hp`) for MiniMax-H3 ControlNet / Ref2VA video generation. Use whenever a story shot needs 3D modeling, camera moves (orbit, dolly, crane, whip-pan), or spatial blocking before rendering on Colab.
---

# Blender 3D Previs Builder (`h3previs`)

Use local headless Blender 5.2.1 (`/Applications/Blender.app/Contents/MacOS/Blender`, verified via `uv run cineforge blender-check`) to build 3D blocking, import `.glb`/`.obj`/`.fbx` assets, animate subjects and cameras, and render frame-accurate (`17k + 5` @ `24fps`) **shaded + depth** previs `.mp4` videos locally in seconds.

---

## 1. Two Recommended MiniMax-H3 Integration Patterns

### Pattern A: Depth ControlNet + Character/Scene Images (Recommended for Best Visual Quality)
- **Why**: Keeps exact 3D camera motion and spatial blocking from Blender while letting MiniMax-H3 render full-detail characters, textures, and lighting from your 2D reference images (`<Picture 1>`, `<Picture 2>`) without leaking flat gray 3D block shading.
- **`storyboard.json` fields**:
  - `"mode": "ref2va"` (or `"fl2va"` if using first/last keyframes)
  - `"blender_script": "blender/shot_03_scene.py"`
  - `"blender_depth_near": 1.0`, `"blender_depth_far": 22.0` (tune to your camera-to-subject & background distances!)
  - `"control_video": "previs/shot_03_depth.mp4"`
  - `"control_strength": 0.8`
  - `"control_start_percent": 0.0`, `"control_end_percent": 0.85`
  - `"ref_images": ["assets/characters/hero.png", "assets/scenes/env.png"]`

### Pattern B: Shaded Motion Reference Video (`<Video 1>`)
- **Why**: Best when the Blender scene itself provides color/lighting mood or coarse motion that MiniMax-H3 should reinterpret via `MiniMaxH3ReferenceToVideo`.
- **`storyboard.json` fields**:
  - `"mode": "ref2va"`
  - `"blender_script": "blender/shot_03_scene.py"`
  - `"ref_images": ["assets/characters/hero.png", "assets/scenes/env.png"]`
  - `"ref_videos": ["previs/shot_03_shaded.mp4"]`
  - `"use_ref_video_audio": false` (Blender previs has no audio)
  - In prompt `subject_definitions:` and `detailed_description:`, refer to the previs clip as `<Video 1>` and explain that `<Subject 1>` (from `<Picture 1>`) replaces the proxy figure in `<Video 1>` inside the environment of `<Picture 2>`.
  - **Coarse White-Model Leakage Prevention (Mandatory when using `*_shaded.mp4` in `ref_videos`)**: Treat primitive proxy shapes as a dynamic motion/camera skeleton only, never final appearance. Explicitly map every proxy object to its final 2D reference and include a negative lock banning `"white-model"`, `"clay shading"`, `"flat proxy textures"`, and `"viewport guides"` in `retention_analysis:` and `detailed_description:` (`cineforge validate` warns if this lock is omitted).

---

## 2. Writing `stories/<story_id>/blender/<shot_id>_scene.py`

Every scene script runs inside Blender 5.2.1 with `h3previs` available on `sys.path`:

```python
import h3previs as hp

scene = hp.reset_scene(bg_color=(0.04, 0.05, 0.10))
hp.add_ground(size=60.0, z=0.0, color=(0.12, 0.13, 0.16))

# Build environment blocking (buildings, props, ledges)
hp.add_box("RooftopLedge", size=(8.0, 6.0, 0.5), location=(0.0, 0.0, -0.25), color=(0.16, 0.18, 0.22))
hp.add_box("NeonTowerL", size=(4.0, 4.0, 14.0), location=(-6.5, 9.0, 5.0), color=(0.10, 0.16, 0.28))
hp.add_box("NeonSign", size=(2.6, 0.2, 1.2), location=(3.2, 4.5, 2.2), color=(0.0, 0.85, 1.0), emission_strength=2.5)

# Add hero proxy (or hp.import_model("assets/models3d/hero.glb"))
hero = hp.add_character_proxy("HeroCat", location=(0.0, 0.0, 0.0), yaw_deg=180.0, height=1.1, color=(0.95, 0.52, 0.20))

# Animate subject using normalized time t=0.0..1.0 (maps to 1..H3_FRAME_COUNT)
hp.keyframe(hero, t=0.0, location=(0.0, -1.8, 0.65), rotation_deg=(0.0, 0.0, 180.0))
hp.keyframe(hero, t=0.35, location=(0.0, 0.0, 0.0), rotation_deg=(0.0, 0.0, 180.0))
hp.keyframe(hero, t=1.0, location=(0.0, 0.0, 0.0), rotation_deg=(0.0, 0.0, 165.0))

hp.setup_three_point_lighting(target=(0.0, 0.0, 0.8), key_energy=1500.0)

# Orbit / pull-back camera locked onto hero
hp.animate_camera(
    keyframes=[
        {"t": 0.0, "location": (2.2, -3.4, 1.4), "lens_mm": 35.0},
        {"t": 0.5, "location": (0.8, -3.8, 1.2), "lens_mm": 35.0},
        {"t": 1.0, "location": (-1.6, -4.6, 1.5), "lens_mm": 32.0},
    ],
    look_at=hero,
    look_at_offset=(0.0, 0.0, 0.6),
)
```

### Blender 5.2.1 Guardrails
- **NEVER** set `scene.render.engine = "BLENDER_WORKBENCH"` or `"BLENDER_EEVEE_NEXT"` (Blender 5.2.1 only exposes `"BLENDER_EEVEE"`).
- **NEVER** reference `scene.node_tree` (removed in Blender 5.0+).
- Always ensure `scene.camera` is assigned (via `hp.animate_camera(...)` or `scene.camera = ...`).
- Keep main subjects within `[blender_depth_near, blender_depth_far]` (default `0.5m .. 25.0m`) so the depth pass has crisp foreground/background separation.

---

## 3. Render & Visual QC Loop (Mandatory Before Cloud GPU)

1. Run local previs (fast, zero Colab CU cost):
   ```bash
   uv run cineforge previs stories/<story_id>/storyboard.json
   ```
2. **Inspect the generated contact sheet with `read_file`**:
   - Open `stories/<story_id>/previs/<shot_id>_contact.png`.
   - Verify both rows (`shaded` and `depth`) at start / mid / end frames:
     - Is the subject clearly framed and not clipped off-screen?
     - Does the `depth` row show clear grayscale contrast (bright foreground subject, darker background), rather than all-white or all-black?
   - If framing or depth range needs adjustment, tweak `blender_depth_near` / `blender_depth_far` or camera coordinates and re-run `uv run cineforge previs ...` before spending Colab GPU Compute Units.
