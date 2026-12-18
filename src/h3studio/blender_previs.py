"""Headless Blender 5.2.1 previs engine: builds 3D scenes and renders shaded & depth MP4s."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Optional

from PIL import Image, ImageDraw

from h3studio.media import ffmpeg_bin

DEFAULT_MAC_BLENDER = "/Applications/Blender.app/Contents/MacOS/Blender"

_H3PREVIS_MODULE_SOURCE = r'''"""Helper library imported as `import h3previs as hp` inside headless Blender scene scripts."""
import math
import os
from pathlib import Path
import bpy
import mathutils

H3_FRAME_COUNT = int(os.environ.get("H3_FRAME_COUNT", "124"))
H3_FPS = int(os.environ.get("H3_FPS", "24"))
H3_WIDTH = int(os.environ.get("H3_WIDTH", "672"))
H3_HEIGHT = int(os.environ.get("H3_HEIGHT", "384"))


def reset_scene(bg_color=(0.05, 0.06, 0.10)):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.frame_start = 1
    scene.frame_end = H3_FRAME_COUNT
    scene.render.fps = H3_FPS

    if scene.world is None:
        scene.world = bpy.data.worlds.new("H3World")
    nt = scene.world.node_tree
    if nt is None:
        scene.world.use_nodes = True
        nt = scene.world.node_tree
    bg = nt.nodes.get("Background")
    if bg is not None:
        bg.inputs[0].default_value = (bg_color[0], bg_color[1], bg_color[2], 1.0)
        bg.inputs[1].default_value = 1.0
    return scene


def make_material(name, color=(0.75, 0.75, 0.75), roughness=0.55, metallic=0.0, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    if mat.node_tree is None:
        mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf is None:
        nt.nodes.clear()
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    rgba = (float(color[0]), float(color[1]), float(color[2]), 1.0)
    bsdf.inputs["Base Color"].default_value = rgba
    if "Roughness" in bsdf.inputs:
        bsdf.inputs["Roughness"].default_value = float(roughness)
    if "Metallic" in bsdf.inputs:
        bsdf.inputs["Metallic"].default_value = float(metallic)
    if emission_strength > 0.0 and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = rgba
        bsdf.inputs["Emission Strength"].default_value = float(emission_strength)
    return mat


def _assign_material(obj, name, color, roughness=0.55, metallic=0.0, emission_strength=0.0):
    mat = make_material(name, color=color, roughness=roughness, metallic=metallic, emission_strength=emission_strength)
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)
    return obj


def add_ground(size=50.0, z=0.0, color=(0.14, 0.15, 0.18), roughness=0.75):
    bpy.ops.mesh.primitive_plane_add(size=size, location=(0.0, 0.0, z))
    obj = bpy.context.active_object
    obj.name = "Ground"
    return _assign_material(obj, "GroundMat", color, roughness=roughness)


def add_box(name="Box", size=(1.0, 1.0, 1.0), location=(0.0, 0.0, 0.5), rotation_deg=(0.0, 0.0, 0.0), color=(0.6, 0.65, 0.7), roughness=0.5, metallic=0.0, emission_strength=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=location)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (float(size[0]), float(size[1]), float(size[2]))
    obj.rotation_euler = tuple(math.radians(a) for a in rotation_deg)
    return _assign_material(obj, f"{name}_Mat", color, roughness=roughness, metallic=metallic, emission_strength=emission_strength)


def add_cylinder(name="Cylinder", radius=0.5, depth=2.0, location=(0.0, 0.0, 1.0), rotation_deg=(0.0, 0.0, 0.0), color=(0.6, 0.65, 0.7), roughness=0.5, metallic=0.0, emission_strength=0.0):
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=depth, location=location)
    obj = bpy.context.active_object
    obj.name = name
    obj.rotation_euler = tuple(math.radians(a) for a in rotation_deg)
    return _assign_material(obj, f"{name}_Mat", color, roughness=roughness, metallic=metallic, emission_strength=emission_strength)


def add_sphere(name="Sphere", radius=0.5, location=(0.0, 0.0, 0.5), color=(0.7, 0.7, 0.7), roughness=0.4, metallic=0.0, emission_strength=0.0):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=radius, location=location)
    obj = bpy.context.active_object
    obj.name = name
    return _assign_material(obj, f"{name}_Mat", color, roughness=roughness, metallic=metallic, emission_strength=emission_strength)


def add_character_proxy(name="HeroProxy", location=(0.0, 0.0, 0.0), yaw_deg=0.0, height=1.75, color=(0.92, 0.48, 0.22)):
    """Create a stylized articulated-proportions proxy rooted at ground level, facing +Y."""
    root = bpy.data.objects.new(name, None)
    root.empty_display_type = "PLAIN_AXES"
    root.empty_display_size = 0.25
    bpy.context.collection.objects.link(root)
    root.location = location
    root.rotation_euler = (0.0, 0.0, math.radians(yaw_deg))

    s = float(height) / 1.75

    def _part(part_obj, part_color, emissive=0.0):
        part_obj.parent = root
        return _assign_material(part_obj, f"{part_obj.name}_Mat", part_color, roughness=0.45, emission_strength=emissive)

    # Legs
    for side, sx in (("L", -0.11 * s), ("R", 0.11 * s)):
        bpy.ops.mesh.primitive_cylinder_add(radius=0.075 * s, depth=0.78 * s, location=(sx, 0.0, 0.39 * s))
        leg = bpy.context.active_object
        leg.name = f"{name}_Leg_{side}"
        _part(leg, (color[0] * 0.65, color[1] * 0.65, color[2] * 0.65))

    # Torso
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, 1.05 * s))
    torso = bpy.context.active_object
    torso.name = f"{name}_Torso"
    torso.scale = (0.36 * s, 0.22 * s, 0.54 * s)
    _part(torso, color)

    # Arms
    for side, sx in (("L", -0.25 * s), ("R", 0.25 * s)):
        bpy.ops.mesh.primitive_cylinder_add(radius=0.055 * s, depth=0.52 * s, location=(sx, 0.0, 1.02 * s))
        arm = bpy.context.active_object
        arm.name = f"{name}_Arm_{side}"
        _part(arm, color)

    # Head
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.145 * s, location=(0.0, 0.0, 1.48 * s))
    head = bpy.context.active_object
    head.name = f"{name}_Head"
    _part(head, color)

    # Forward visor / nose marker facing local +Y
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.135 * s, 1.50 * s))
    visor = bpy.context.active_object
    visor.name = f"{name}_Visor"
    visor.scale = (0.18 * s, 0.07 * s, 0.06 * s)
    _part(visor, (0.15, 0.85, 1.0), emissive=1.5)

    return root


def import_model(filepath, name=None, location=(0.0, 0.0, 0.0), rotation_deg=(0.0, 0.0, 0.0), scale=1.0):
    p = Path(filepath)
    if not p.is_file():
        raise FileNotFoundError(f"3D asset not found: {p}")
    before = set(bpy.data.objects)
    ext = p.suffix.lower()
    if ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=str(p))
    elif ext == ".obj":
        bpy.ops.wm.obj_import(filepath=str(p))
    elif ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=str(p))
    else:
        raise ValueError(f"Unsupported 3D format '{ext}'; expected .glb/.gltf/.obj/.fbx")
    added = [o for o in bpy.data.objects if o not in before]
    root = bpy.data.objects.new(name or p.stem, None)
    bpy.context.collection.objects.link(root)
    for o in added:
        if o.parent is None:
            o.parent = root
    root.location = location
    root.rotation_euler = tuple(math.radians(a) for a in rotation_deg)
    root.scale = (scale, scale, scale) if isinstance(scale, (int, float)) else scale
    return root


def add_sun(rotation_deg=(50.0, 0.0, 35.0), energy=3.5, color=(1.0, 0.96, 0.9)):
    light_data = bpy.data.lights.new(name="SunLight", type="SUN")
    light_data.energy = float(energy)
    light_data.color = color
    light_obj = bpy.data.objects.new(name="SunLight", object_data=light_data)
    bpy.context.collection.objects.link(light_obj)
    light_obj.rotation_euler = tuple(math.radians(a) for a in rotation_deg)
    return light_obj


def _point_at(obj, target_pos):
    direction = mathutils.Vector(target_pos) - obj.location
    rot_quat = direction.to_track_quat("-Z", "Y")
    obj.rotation_euler = rot_quat.to_euler()


def setup_three_point_lighting(target=(0.0, 0.0, 1.0), key_energy=1200.0):
    lights = []
    specs = [
        ("KeyLight", (target[0] + 4.0, target[1] - 4.0, target[2] + 4.5), key_energy, (1.0, 0.95, 0.90), 2.0),
        ("FillLight", (target[0] - 4.5, target[1] - 2.5, target[2] + 2.5), key_energy * 0.45, (0.75, 0.88, 1.0), 3.0),
        ("RimLight", (target[0] - 1.5, target[1] + 4.5, target[2] + 3.0), key_energy * 0.85, (0.35, 0.85, 1.0), 1.5),
    ]
    for lname, pos, energy, color, size in specs:
        ldata = bpy.data.lights.new(name=lname, type="AREA")
        ldata.energy = float(energy)
        ldata.color = color
        ldata.size = float(size)
        lobj = bpy.data.objects.new(name=lname, object_data=ldata)
        bpy.context.collection.objects.link(lobj)
        lobj.location = pos
        _point_at(lobj, target)
        lights.append(lobj)
    return lights


def resolve_frame(frame=None, t=None):
    if frame is not None:
        return int(round(frame))
    if t is not None:
        t_clamped = max(0.0, min(1.0, float(t)))
        return 1 + int(round(t_clamped * max(0, H3_FRAME_COUNT - 1)))
    raise ValueError("Provide either frame or t (0.0..1.0).")


def keyframe(obj, frame=None, *, t=None, location=None, rotation_deg=None, scale=None):
    f = resolve_frame(frame=frame, t=t)
    if location is not None:
        obj.location = tuple(float(v) for v in location)
        obj.keyframe_insert(data_path="location", frame=f)
    if rotation_deg is not None:
        obj.rotation_euler = tuple(math.radians(float(a)) for a in rotation_deg)
        obj.keyframe_insert(data_path="rotation_euler", frame=f)
    if scale is not None:
        s = (scale, scale, scale) if isinstance(scale, (int, float)) else scale
        obj.scale = tuple(float(v) for v in s)
        obj.keyframe_insert(data_path="scale", frame=f)
    return obj


def animate_camera(keyframes, lens_mm=35.0, look_at=None, look_at_offset=(0.0, 0.0, 1.0)):
    cam_data = bpy.data.cameras.new(name="H3Camera")
    cam_data.lens = float(lens_mm)
    cam_data.clip_start = 0.05
    cam_data.clip_end = 500.0
    cam_obj = bpy.data.objects.new(name="H3Camera", object_data=cam_data)
    bpy.context.collection.objects.link(cam_obj)
    bpy.context.scene.camera = cam_obj

    if look_at is not None:
        target_empty = bpy.data.objects.new(name="H3CameraTarget", object_data=None)
        bpy.context.collection.objects.link(target_empty)
        if isinstance(look_at, bpy.types.Object):
            target_empty.parent = look_at
            target_empty.location = tuple(float(v) for v in look_at_offset)
        else:
            target_empty.location = tuple(float(v) for v in look_at)
        c = cam_obj.constraints.new(type="TRACK_TO")
        c.target = target_empty
        c.track_axis = "TRACK_NEGATIVE_Z"
        c.up_axis = "UP_Y"

    for kf in keyframes:
        f = resolve_frame(frame=kf.get("frame"), t=kf.get("t"))
        if "location" in kf:
            cam_obj.location = tuple(float(v) for v in kf["location"])
            cam_obj.keyframe_insert(data_path="location", frame=f)
        if "rotation_deg" in kf and look_at is None:
            cam_obj.rotation_euler = tuple(math.radians(float(a)) for a in kf["rotation_deg"])
            cam_obj.keyframe_insert(data_path="rotation_euler", frame=f)
        if "lens_mm" in kf:
            cam_data.lens = float(kf["lens_mm"])
            cam_data.keyframe_insert(data_path="lens", frame=f)

    return cam_obj
'''


_BLENDER_DRIVER_SOURCE = r'''"""Headless Blender driver executed by h3studio."""
import json
import os
import sys
from pathlib import Path

import bpy

CFG = json.loads(os.environ["H3_BLENDER_CFG"])
HELPER_DIR = CFG["helper_dir"]
if HELPER_DIR not in sys.path:
    sys.path.insert(0, HELPER_DIR)

# Execute agent's Blender scene script
script_path = Path(CFG["script_path"])
ns = {"__name__": "__main__", "__file__": str(script_path)}
exec(compile(script_path.read_text(encoding="utf-8"), str(script_path), "exec"), ns)

scene = bpy.context.scene
if scene.camera is None:
    raise RuntimeError(f"Blender script '{script_path}' did not create or assign scene.camera.")

scene.render.engine = "BLENDER_EEVEE"
scene.frame_start = 1
scene.frame_end = int(CFG["frame_count"])
scene.render.fps = int(CFG["fps"])
scene.render.resolution_x = int(CFG["width"])
scene.render.resolution_y = int(CFG["height"])
scene.render.resolution_percentage = 100
scene.eevee.taa_render_samples = int(CFG["samples"])
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGB"

if CFG.get("save_blend_path"):
    blend_out = Path(CFG["save_blend_path"])
    blend_out.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_out))

if CFG.get("shaded_dir"):
    shaded_dir = Path(CFG["shaded_dir"])
    shaded_dir.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(shaded_dir / "frame_")
    bpy.ops.render.render(animation=True)

if CFG.get("depth_dir"):
    depth_dir = Path(CFG["depth_dir"])
    depth_dir.mkdir(parents=True, exist_ok=True)

    # Create linear depth override material: white (1.0) at depth_near, black (0.0) at depth_far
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
    scene.eevee.taa_render_samples = max(1, min(4, int(CFG["samples"])))
    bpy.context.view_layer.material_override = mat

    scene.render.filepath = str(depth_dir / "frame_")
    bpy.ops.render.render(animation=True)
'''


def resolve_blender_bin() -> str:
    """Locate the local Blender binary via BLENDER_BIN, macOS app bundle, or PATH."""
    env_bin = os.environ.get("BLENDER_BIN", "").strip()
    if env_bin:
        p = Path(env_bin)
        if p.is_file():
            return str(p)
        found_env = shutil.which(env_bin)
        if found_env:
            return found_env
    if Path(DEFAULT_MAC_BLENDER).is_file():
        return DEFAULT_MAC_BLENDER
    found = shutil.which("blender")
    if found:
        return found
    raise RuntimeError(
        f"Blender executable not found (checked BLENDER_BIN, {DEFAULT_MAC_BLENDER}, and PATH)."
    )


def check_blender_version() -> str:
    """Return the installed Blender version line without opening the GUI."""
    bin_path = resolve_blender_bin()
    res = subprocess.run([bin_path, "--version"], capture_output=True, text=True, timeout=15, check=True)
    lines = [ln.strip() for ln in res.stdout.splitlines() if ln.strip()]
    return lines[0] if lines else "Blender (unknown version)"


def _encode_png_sequence(seq_dir: Path, output_mp4: Path, fps: int) -> Path:
    output_mp4.parent.mkdir(parents=True, exist_ok=True)
    pattern = str(seq_dir / "frame_%04d.png")
    cmd = [
        ffmpeg_bin(),
        "-y",
        "-framerate",
        str(fps),
        "-i",
        pattern,
        "-c:v",
        "libx264",
        "-crf",
        "18",
        "-preset",
        "fast",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        str(output_mp4),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"ffmpeg failed encoding Blender PNG sequence:\n{res.stderr}")
    if not output_mp4.is_file() or output_mp4.stat().st_size == 0:
        raise RuntimeError(f"Encoded previs video missing or empty: {output_mp4}")
    return output_mp4


def _build_contact_sheet(
    shaded_dir: Optional[Path],
    depth_dir: Optional[Path],
    frame_count: int,
    contact_png: Path,
) -> Path:
    """Combine first/mid/last shaded + depth frames into one PNG for fast visual inspection."""
    indices = [1, max(1, (frame_count + 1) // 2), frame_count]
    rows: list[tuple[str, Path]] = []
    if shaded_dir and shaded_dir.is_dir():
        rows.append(("shaded", shaded_dir))
    if depth_dir and depth_dir.is_dir():
        rows.append(("depth", depth_dir))
    if not rows:
        raise RuntimeError("No rendered frame directories available for contact sheet.")

    sample_img = Image.open(rows[0][1] / f"frame_{indices[0]:04d}.png").convert("RGB")
    tw, th = sample_img.size
    header_h = 26
    sheet = Image.new("RGB", (tw * len(indices), (th + header_h) * len(rows)), (18, 20, 26))
    draw = ImageDraw.Draw(sheet)

    for r_idx, (label, fdir) in enumerate(rows):
        y_off = r_idx * (th + header_h)
        for c_idx, f_idx in enumerate(indices):
            x_off = c_idx * tw
            fp = fdir / f"frame_{f_idx:04d}.png"
            tile = Image.open(fp).convert("RGB")
            draw.text((x_off + 8, y_off + 5), f"{label} | frame {f_idx}/{frame_count}", fill=(230, 235, 245))
            sheet.paste(tile, (x_off, y_off + header_h))

    contact_png.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(contact_png)
    return contact_png


def render_blender_script(
    script_path: Path,
    *,
    output_shaded_mp4: Optional[Path] = None,
    output_depth_mp4: Optional[Path] = None,
    output_contact_png: Optional[Path] = None,
    save_blend_path: Optional[Path] = None,
    width: int = 1344,
    height: int = 768,
    fps: int = 24,
    frame_count: int = 124,
    render_scale: float = 0.5,
    samples: int = 8,
    depth_near: float = 0.5,
    depth_far: float = 25.0,
) -> dict[str, Path]:
    """Execute a Blender Python script headlessly and export shaded/depth MP4s + contact sheet."""
    if not script_path.is_file():
        raise FileNotFoundError(f"Blender script not found: {script_path}")
    if output_shaded_mp4 is None and output_depth_mp4 is None:
        raise ValueError("Specify at least one of output_shaded_mp4 or output_depth_mp4.")

    rw = max(64, (round(width * render_scale) // 2) * 2)
    rh = max(64, (round(height * render_scale) // 2) * 2)
    blender_bin = resolve_blender_bin()

    results: dict[str, Path] = {}
    with tempfile.TemporaryDirectory(prefix="h3_blender_") as tmp:
        tmp_dir = Path(tmp)
        helper_dir = tmp_dir / "helper"
        helper_dir.mkdir()
        (helper_dir / "h3previs.py").write_text(_H3PREVIS_MODULE_SOURCE, encoding="utf-8")
        driver_path = tmp_dir / "driver.py"
        driver_path.write_text(_BLENDER_DRIVER_SOURCE, encoding="utf-8")

        shaded_dir = (tmp_dir / "shaded") if (output_shaded_mp4 or output_contact_png) else None
        depth_dir = (tmp_dir / "depth") if output_depth_mp4 else None

        cfg = {
            "helper_dir": str(helper_dir),
            "script_path": str(script_path.resolve()),
            "frame_count": int(frame_count),
            "fps": int(fps),
            "width": rw,
            "height": rh,
            "samples": int(samples),
            "depth_near": float(depth_near),
            "depth_far": float(depth_far),
            "save_blend_path": str(save_blend_path.resolve()) if save_blend_path else None,
            "shaded_dir": str(shaded_dir) if shaded_dir else None,
            "depth_dir": str(depth_dir) if depth_dir else None,
        }

        env = os.environ.copy()
        env["H3_BLENDER_CFG"] = json.dumps(cfg)
        env["H3_FRAME_COUNT"] = str(frame_count)
        env["H3_FPS"] = str(fps)
        env["H3_WIDTH"] = str(rw)
        env["H3_HEIGHT"] = str(rh)

        cmd = [
            blender_bin,
            "--background",
            "--factory-startup",
            "--python-exit-code",
            "1",
            "--python",
            str(driver_path),
        ]
        res = subprocess.run(cmd, env=env, capture_output=True, text=True, timeout=1800)
        if res.returncode != 0:
            raise RuntimeError(
                f"Blender previs render failed (exit={res.returncode}) for {script_path}:\n"
                f"STDOUT:\n{res.stdout[-3000:]}\nSTDERR:\n{res.stderr[-3000:]}"
            )

        if shaded_dir and output_shaded_mp4:
            results["shaded_mp4"] = _encode_png_sequence(shaded_dir, output_shaded_mp4, fps=fps)
        if depth_dir and output_depth_mp4:
            results["depth_mp4"] = _encode_png_sequence(depth_dir, output_depth_mp4, fps=fps)
        if output_contact_png:
            results["contact_png"] = _build_contact_sheet(shaded_dir, depth_dir, frame_count, output_contact_png)
        if save_blend_path and save_blend_path.is_file():
            results["blend"] = save_blend_path

    return results
