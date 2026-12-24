"""Orchestrator for the shared 3D Notre-Dame coronation world (bullet-time previs).

Assembles:
- scene_kit.make_materials()
- env_architecture.build_architecture(mats)      (architecture, High Altar, drapes, 42 balcony spectators)
- cast_heroes.build_heroes_and_clergy(mats)      (Napoleon, Joséphine, train-bearers, Pope, clergy)
- cast_court.build_court_and_foreground(mats)    (foreground marshals, Bonaparte family, 3-tier court)

Strictly Blender 5.2.1 EEVEE safe (no BLENDER_WORKBENCH, BLENDER_EEVEE_NEXT, scene.node_tree, or DOF).
"""

from __future__ import annotations

import bpy
import h3previs as hp
import mathutils

import cast_court
import cast_heroes
import env_architecture
import scene_kit


def _smoothstep(u: float) -> float:
    u = max(0.0, min(1.0, float(u)))
    return u * u * (3.0 - 2.0 * u)


def _point_light_at(obj: bpy.types.Object, target_pos: tuple[float, float, float]) -> None:
    direction = mathutils.Vector(target_pos) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def _add_area_light(
    name: str,
    location: tuple[float, float, float],
    target: tuple[float, float, float],
    *,
    energy: float,
    color: tuple[float, float, float],
    size: float,
) -> bpy.types.Object:
    ldata = bpy.data.lights.new(name, type="AREA")
    ldata.energy = float(energy)
    ldata.color = color
    ldata.size = float(size)
    lobj = bpy.data.objects.new(name, ldata)
    bpy.context.collection.objects.link(lobj)
    lobj.location = location
    _point_light_at(lobj, target)
    return lobj


def _add_spot_light(
    name: str,
    location: tuple[float, float, float],
    target: tuple[float, float, float],
    *,
    energy: float,
    color: tuple[float, float, float],
    spot_deg: float = 36.0,
    blend: float = 0.55,
    radius: float = 0.45,
) -> bpy.types.Object:
    import math

    ldata = bpy.data.lights.new(name, type="SPOT")
    ldata.energy = float(energy)
    ldata.color = color
    ldata.spot_size = math.radians(spot_deg)
    ldata.spot_blend = float(blend)
    ldata.shadow_soft_size = float(radius)
    lobj = bpy.data.objects.new(name, ldata)
    bpy.context.collection.objects.link(lobj)
    lobj.location = location
    _point_light_at(lobj, target)
    return lobj


def _add_point_light(
    name: str,
    location: tuple[float, float, float],
    *,
    energy: float,
    color: tuple[float, float, float],
    radius: float = 0.25,
) -> bpy.types.Object:
    ldata = bpy.data.lights.new(name, type="POINT")
    ldata.energy = float(energy)
    ldata.color = color
    ldata.shadow_soft_size = float(radius)
    lobj = bpy.data.objects.new(name, ldata)
    bpy.context.collection.objects.link(lobj)
    lobj.location = location
    return lobj


def _setup_lighting() -> None:
    """Rembrandt/Kubrick warm candlelit chiaroscuro + cool gothic window rim."""
    scene = bpy.context.scene
    scene.view_settings.exposure = -0.35

    # Diagonal golden cathedral shaft onto Napoleon, Joséphine, and the emerald dais
    _add_area_light(
        "CathedralKey",
        (-4.2, -3.2, 8.2),
        (0.25, 0.50, 1.55),
        energy=1150.0,
        color=(1.0, 0.85, 0.64),
        size=3.0,
    )
    # Focused warm crown/hero accent spot carving faces & gilded embroidery
    _add_spot_light(
        "CrownAccent",
        (-1.6, -1.8, 5.2),
        (0.25, 0.45, 2.05),
        energy=720.0,
        color=(1.0, 0.84, 0.56),
        spot_deg=34.0,
        blend=0.58,
        radius=0.40,
    )
    # Rich amber altar candle glow bathing High Altar, right drapes, and Pope Pius VII
    _add_area_light(
        "AltarCandleBounce",
        (4.45, 1.45, 5.00),
        (0.65, 0.55, 1.85),
        energy=440.0,
        color=(1.0, 0.64, 0.28),
        size=2.0,
    )
    _add_point_light("AltarFlameGlow_L", (4.05, 2.15, 6.22), energy=150.0, color=(1.0, 0.60, 0.20), radius=0.30)
    _add_point_light("AltarFlameGlow_R", (4.85, 2.15, 6.22), energy=150.0, color=(1.0, 0.60, 0.20), radius=0.30)
    # Cool gothic daylight rim through the center arched lattice window for warm/cool separation
    _add_area_light(
        "GothicWindowRim",
        (0.45, 9.25, 7.20),
        (0.35, 1.20, 2.00),
        energy=380.0,
        color=(0.64, 0.78, 1.0),
        size=2.8,
    )
    # Gentle warm gallery bounce so Madame Mère and the 42 balcony spectators read clearly
    _add_area_light(
        "GalleryFill",
        (1.60, 2.80, 6.20),
        (1.50, 8.20, 5.00),
        energy=220.0,
        color=(1.0, 0.84, 0.62),
        size=3.6,
    )
    # Soft fill across Bonaparte sisters, papal tapestry, and left court flank
    _add_area_light(
        "LeftWingFill",
        (-5.20, -3.60, 5.20),
        (-4.60, 1.20, 1.40),
        energy=210.0,
        color=(0.98, 0.82, 0.62),
        size=3.4,
    )
    # Subtle rim separating dark foreground Marshal R1-R4 cloaks during Shot 04 wipe
    _add_area_light(
        "RightForegroundRim",
        (3.60, -4.60, 3.80),
        (2.40, -1.20, 1.40),
        energy=140.0,
        color=(1.0, 0.82, 0.62),
        size=2.2,
    )


def build_coronation_world() -> dict[str, int]:
    """Build the entire shared Notre-Dame coronation scene and return figure counts by zone."""
    hp.reset_scene(bg_color=(0.018, 0.020, 0.028))
    mats = scene_kit.make_materials()

    balcony_count = env_architecture.build_architecture(mats)
    hero_count = cast_heroes.build_heroes_and_clergy(mats)
    court_count = cast_court.build_court_and_foreground(mats)
    _setup_lighting()

    # Keep Blender 5.2.1 EEVEE safe; never touch scene.node_tree or enable camera DOF.
    counts = {
        "balconies": int(balcony_count or 0),
        "heroes_and_clergy": int(hero_count or 0),
        "court_and_foreground": int(court_count or 0),
    }
    counts["total"] = counts["balconies"] + counts["heroes_and_clergy"] + counts["court_and_foreground"]
    print(f"[CoronationWorld] Built scene: {counts}")
    return counts


def _sample_polyline(points, u: float) -> tuple[float, float, float]:
    """Linearly interpolate a 3D tuple along an ordered list of control points."""
    if len(points) == 1:
        return tuple(float(v) for v in points[0])
    scaled = max(0.0, min(1.0, u)) * (len(points) - 1)
    idx = min(len(points) - 2, int(scaled))
    frac = scaled - idx
    p0 = points[idx]
    p1 = points[idx + 1]
    return (
        float(p0[0] + (p1[0] - p0[0]) * frac),
        float(p0[1] + (p1[1] - p0[1]) * frac),
        float(p0[2] + (p1[2] - p0[2]) * frac),
    )


def animate_cinema_camera(cam_points, target_points, lens_keyframes=None, steps=7):
    """Create a smoothstep-eased cinema camera tracking a smoothstep-eased target empty (no DOF)."""
    target_empty = bpy.data.objects.new(name="H3CinemaTarget", object_data=None)
    bpy.context.collection.objects.link(target_empty)

    cam_kfs = []
    for i in range(steps):
        t = i / float(steps - 1)
        eased = _smoothstep(t)
        loc = _sample_polyline(cam_points, eased)
        tgt = _sample_polyline(target_points, eased)
        hp.keyframe(target_empty, t=t, location=tgt)
        kf = {"t": t, "location": loc}
        if lens_keyframes is not None:
            l0, l1 = lens_keyframes
            kf["lens_mm"] = float(l0 + (l1 - l0) * eased)
        cam_kfs.append(kf)

    base_lens = float(lens_keyframes[0]) if lens_keyframes is not None else 35.0
    cam_obj = hp.animate_camera(
        keyframes=cam_kfs,
        lens_mm=base_lens,
        look_at=target_empty,
        look_at_offset=(0.0, 0.0, 0.0),
    )
    cam_obj.data.dof.use_dof = False
    return cam_obj
