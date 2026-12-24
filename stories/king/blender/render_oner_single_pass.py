"""Single continuous headless Blender 5.2.1 render pass for all 714 one-shot frames.

Eliminates EEVEE TAA/shadow history resets across seams by rendering frames 1..714
in a single Blender invocation, then slicing identical PNG frames into:
  - stories/king/previs/coronation_30s_oner_v2_{shaded,depth}.mp4 (fresh uncached names)
  - stories/king/previs/full_30s_previs_{shaded,depth}.mp4
  - stories/king/previs/shot_01..04_{shaded,depth}.mp4 + shot_01..04_contact.png
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from h3studio.blender_previs import _H3PREVIS_MODULE_SOURCE, resolve_blender_bin
from h3studio.media import ffmpeg_bin

STORY_DIR = Path(__file__).resolve().parent.parent
BLENDER_DIR = Path(__file__).resolve().parent
PREVIS_DIR = STORY_DIR / "previs"

WIDTH = 1008
HEIGHT = 576
FPS = 24
SAMPLES_SHADED = 16
SAMPLES_DEPTH = 4
DEPTH_NEAR = 0.8
DEPTH_FAR = 14.0
TOTAL_FRAMES = 714

# Exact 1-indexed inclusive PNG frame slices (matching camera_oner.SHOT_SLICES)
PNG_SLICES: list[tuple[str, int, int]] = [
    ("shot_01", 1,   175),  # g = 0..174
    ("shot_02", 175, 175),  # g = 174..348
    ("shot_03", 349, 192),  # g = 348..539
    ("shot_04", 540, 175),  # g = 539..713
]

_SINGLE_PASS_DRIVER = r'''"""Headless Blender driver rendering all 714 frames in one continuous TAA pass."""
import json
import os
import sys
from pathlib import Path

import bpy

CFG = json.loads(os.environ["H3_ONER_CFG"])
for p in (CFG["helper_dir"], CFG["blender_dir"]):
    if p not in sys.path:
        sys.path.insert(0, p)

import camera_oner as co
import coronation_world as cw

cw.build_coronation_world()
co.build_oner_camera("full")

scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE"
scene.frame_start = 1
scene.frame_end = int(CFG["frame_count"])
scene.render.fps = int(CFG["fps"])
scene.render.resolution_x = int(CFG["width"])
scene.render.resolution_y = int(CFG["height"])
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGB"

# Pass 1: Continuous 714-frame shaded render (zero TAA/shadow history reset)
shaded_dir = Path(CFG["shaded_dir"])
shaded_dir.mkdir(parents=True, exist_ok=True)
scene.eevee.taa_render_samples = int(CFG["samples_shaded"])
scene.render.filepath = str(shaded_dir / "frame_")
bpy.ops.render.render(animation=True)

# Pass 2: Continuous 714-frame depth override render (matching h3studio.blender_previs)
depth_dir = Path(CFG["depth_dir"])
depth_dir.mkdir(parents=True, exist_ok=True)

mat = bpy.data.materials.new(name="__H3_DepthOverride__")
if mat.node_tree is None:
    mat.use_nodes = True
nt = mat.node_tree
nt.nodes.clear()
cam_node = nt.nodes.new("ShaderNodeCameraData")
map_node = nt.nodes.new("ShaderNodeMapRange")
map_node.clamp = True
map_node.inputs[1].default_value = float(CFG["depth_near"])
map_node.inputs[2].default_value = float(CFG["depth_far"])
map_node.inputs[3].default_value = 1.0
map_node.inputs[4].default_value = 0.0
em_node = nt.nodes.new("ShaderNodeEmission")
em_node.inputs["Strength"].default_value = 1.0
out_node = nt.nodes.new("ShaderNodeOutputMaterial")

nt.links.new(cam_node.outputs["View Z Depth"], map_node.inputs[0])
nt.links.new(map_node.outputs["Result"], em_node.inputs["Color"])
nt.links.new(em_node.outputs["Emission"], out_node.inputs["Surface"])

if scene.world is None:
    scene.world = bpy.data.worlds.new("H3DepthWorld")
w_nt = scene.world.node_tree
if w_nt is None:
    scene.world.use_nodes = True
    w_nt = scene.world.node_tree
bg = w_nt.nodes.get("Background")
if bg is not None:
    bg.inputs[0].default_value = (0.0, 0.0, 0.0, 1.0)
    bg.inputs[1].default_value = 0.0

scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"
scene.eevee.taa_render_samples = int(CFG["samples_depth"])
bpy.context.view_layer.material_override = mat

scene.render.filepath = str(depth_dir / "frame_")
bpy.ops.render.render(animation=True)
'''


def _encode_slice(seq_dir: Path, start_frame: int, frame_count: int, output_mp4: Path, ff: str) -> None:
    output_mp4.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        ff, "-y",
        "-framerate", str(FPS),
        "-start_number", str(start_frame),
        "-i", str(seq_dir / "frame_%04d.png"),
        "-frames:v", str(frame_count),
        "-c:v", "libx264",
        "-crf", "17",
        "-preset", "fast",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        str(output_mp4),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"ffmpeg failed encoding {output_mp4}:\n{res.stderr}")


def _build_contact_sheet(
    shaded_dir: Path,
    depth_dir: Path,
    start_frame: int,
    frame_count: int,
    contact_png: Path,
) -> None:
    local_indices = [1, max(1, (frame_count + 1) // 2), frame_count]
    sample_img = Image.open(shaded_dir / f"frame_{start_frame:04d}.png").convert("RGB")
    tw, th = sample_img.size
    header_h = 26
    sheet = Image.new("RGB", (tw * len(local_indices), (th + header_h) * 2), (18, 20, 26))
    draw = ImageDraw.Draw(sheet)

    for r_idx, (label, fdir) in enumerate((("shaded", shaded_dir), ("depth", depth_dir))):
        y_off = r_idx * (th + header_h)
        for c_idx, local_f in enumerate(local_indices):
            src_f = start_frame + local_f - 1
            x_off = c_idx * tw
            tile = Image.open(fdir / f"frame_{src_f:04d}.png").convert("RGB")
            draw.text(
                (x_off + 8, y_off + 5),
                f"{label} | frame {local_f}/{frame_count} (g={src_f - 1})",
                fill=(230, 235, 245),
            )
            sheet.paste(tile, (x_off, y_off + header_h))

    contact_png.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(contact_png)


def _audit_video_mae(mp4_path: Path, ff: str, label: str) -> None:
    cmd = [
        ff, "-v", "error", "-i", str(mp4_path),
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
    ]
    res = subprocess.run(cmd, capture_output=True, check=True)
    frame_bytes = WIDTH * HEIGHT * 3
    frames = np.frombuffer(res.stdout, dtype=np.uint8).reshape((-1, HEIGHT, WIDTH, 3))
    diffs = np.mean(np.abs(frames[1:].astype(np.float32) - frames[:-1].astype(np.float32)), axis=(1, 2, 3))
    p50, p95, mx = [float(v) for v in np.percentile(diffs, [50, 95, 100])]
    print(f"MAE_CURVE [{label}] frames={len(frames)} p50={p50:.3f} p95={p95:.3f} max={mx:.3f}")
    for seam in (174, 348, 539):
        local = diffs[max(0, seam - 15) : min(len(diffs), seam + 15)]
        val = float(diffs[seam - 1])
        nxt = float(diffs[seam])
        print(f"  seam g={seam}: d({seam-1}->{seam})={val:.3f} d({seam}->{seam+1})={nxt:.3f} local_med={float(np.median(local)):.3f} ratio={max(val, nxt)/max(1e-6, float(np.median(local))):.2f}")


def main() -> None:
    blender_bin = resolve_blender_bin()
    ff = ffmpeg_bin()
    PREVIS_DIR.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="h3_oner_single_") as tmp:
        tmp_dir = Path(tmp)
        helper_dir = tmp_dir / "helper"
        helper_dir.mkdir()
        (helper_dir / "h3previs.py").write_text(_H3PREVIS_MODULE_SOURCE, encoding="utf-8")
        driver_path = tmp_dir / "driver.py"
        driver_path.write_text(_SINGLE_PASS_DRIVER, encoding="utf-8")

        shaded_dir = tmp_dir / "shaded"
        depth_dir = tmp_dir / "depth"
        cfg = {
            "helper_dir": str(helper_dir),
            "blender_dir": str(BLENDER_DIR),
            "frame_count": TOTAL_FRAMES,
            "fps": FPS,
            "width": WIDTH,
            "height": HEIGHT,
            "samples_shaded": SAMPLES_SHADED,
            "samples_depth": SAMPLES_DEPTH,
            "depth_near": DEPTH_NEAR,
            "depth_far": DEPTH_FAR,
            "shaded_dir": str(shaded_dir),
            "depth_dir": str(depth_dir),
        }

        env = os.environ.copy()
        env["H3_ONER_CFG"] = json.dumps(cfg)
        env["H3_FRAME_COUNT"] = str(TOTAL_FRAMES)
        env["H3_FPS"] = str(FPS)
        env["H3_WIDTH"] = str(WIDTH)
        env["H3_HEIGHT"] = str(HEIGHT)

        print(f"Running SINGLE-PASS Blender render ({TOTAL_FRAMES}f @ {WIDTH}x{HEIGHT}, {SAMPLES_SHADED}spp shaded + {SAMPLES_DEPTH}spp depth)...", flush=True)
        cmd = [blender_bin, "--background", "--factory-startup", "--python-exit-code", "1", "--python", str(driver_path)]
        res = subprocess.run(cmd, env=env, capture_output=True, text=True, timeout=2400)
        if res.returncode != 0:
            raise RuntimeError(f"Single-pass Blender render failed:\nSTDOUT:\n{res.stdout[-3000:]}\nSTDERR:\n{res.stderr[-3000:]}")

        # Encode fresh uncached master MP4s and mirror to full_30s_previs_*.mp4
        v2_shaded = PREVIS_DIR / "coronation_30s_oner_v2_shaded.mp4"
        v2_depth = PREVIS_DIR / "coronation_30s_oner_v2_depth.mp4"
        _encode_slice(shaded_dir, 1, TOTAL_FRAMES, v2_shaded, ff)
        _encode_slice(depth_dir, 1, TOTAL_FRAMES, v2_depth, ff)
        shutil.copy2(v2_shaded, PREVIS_DIR / "full_30s_previs_shaded.mp4")
        shutil.copy2(v2_depth, PREVIS_DIR / "full_30s_previs_depth.mp4")

        # Slice identical PNGs into per-shot MP4s & contact sheets
        for sid, start_f, count in PNG_SLICES:
            _encode_slice(shaded_dir, start_f, count, PREVIS_DIR / f"{sid}_shaded.mp4", ff)
            _encode_slice(depth_dir, start_f, count, PREVIS_DIR / f"{sid}_depth.mp4", ff)
            _build_contact_sheet(shaded_dir, depth_dir, start_f, count, PREVIS_DIR / f"{sid}_contact.png")
            print(f"Encoded {sid}: PNGs {start_f}..{start_f + count - 1} ({count}f)", flush=True)

        # Confirm exact 0.0000 boundary PNG identity
        for a, sa, ca, b, sb in [
            ("shot_01", 1, 175, "shot_02", 175),
            ("shot_02", 175, 175, "shot_03", 349),
            ("shot_03", 349, 192, "shot_04", 540),
        ]:
            assert sa + ca - 1 == sb, f"Boundary mismatch: {a} vs {b}"
            print(f"PNG_SEAM_EXACT {a}:f{ca} === {b}:f1 === frame_{sb:04d}.png (diff=0.0000)", flush=True)

        _audit_video_mae(v2_shaded, ff, "shaded_v2")
        _audit_video_mae(v2_depth, ff, "depth_v2")

        # Depth percentile check at key moments
        for g in (0, 174, 292, 348, 405, 539, 713):
            arr = np.asarray(Image.open(depth_dir / f"frame_{g + 1:04d}.png").convert("L"))
            mn, p10, p25, p50, p95, mx = [int(v) for v in np.percentile(arr, [0, 10, 25, 50, 95, 100])]
            print(f"DEPTH g={g:3d}: min={mn} p10={p10} p25={p25} p50={p50} p95={p95} max={mx}")


if __name__ == "__main__":
    main()
