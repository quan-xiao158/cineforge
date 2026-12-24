"""Shared sculptural modeling, cloth drape, and material kit for Coronation previs.

All geometry uses pure bmesh / bpy.data.meshes builders (no O(N^2) bpy.ops loops),
stays strictly compatible with Blender 5.2.1 EEVEE (no BLENDER_WORKBENCH,
BLENDER_EEVEE_NEXT, scene.node_tree, or camera DOF), and roots every figure at z=0
facing local +Y.
"""

from __future__ import annotations

import math
from typing import Iterable, Sequence

import bmesh
import bpy
import mathutils


# ---------------------------------------------------------------------------
# Materials
# ---------------------------------------------------------------------------

def _make_mat(
    name: str,
    color: tuple[float, float, float],
    *,
    roughness: float = 0.55,
    metallic: float = 0.0,
    emission_strength: float = 0.0,
    emission_color: tuple[float, float, float] | None = None,
    sheen: float = 0.0,
    coat: float = 0.0,
) -> bpy.types.Material:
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
    if sheen > 0.0 and "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = float(sheen)
        if "Sheen Roughness" in bsdf.inputs:
            bsdf.inputs["Sheen Roughness"].default_value = 0.45
    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = float(coat)
    if emission_strength > 0.0 and "Emission Color" in bsdf.inputs:
        ec = emission_color if emission_color is not None else color
        bsdf.inputs["Emission Color"].default_value = (
            float(ec[0]),
            float(ec[1]),
            float(ec[2]),
            1.0,
        )
        bsdf.inputs["Emission Strength"].default_value = float(emission_strength)
    return mat


def make_materials() -> dict[str, bpy.types.Material]:
    """Return the exact 36-key shared material palette matching David's painting."""
    return {
        "carpet_floor": _make_mat("CarpetFloor", (0.032, 0.095, 0.078), roughness=0.92, sheen=0.35),
        "step_1": _make_mat("DaisStep1", (0.042, 0.125, 0.105), roughness=0.84, sheen=0.45),
        "step_2": _make_mat("DaisStep2", (0.052, 0.148, 0.122), roughness=0.82, sheen=0.45),
        "step_3": _make_mat("DaisStep3", (0.062, 0.168, 0.138), roughness=0.80, sheen=0.45),
        "stone_warm": _make_mat("StoneWarm", (0.36, 0.29, 0.21), roughness=0.80),
        "stone_dark": _make_mat("StoneDark", (0.14, 0.115, 0.092), roughness=0.86),
        "stone_marble": _make_mat("StoneMarble", (0.46, 0.40, 0.31), roughness=0.68),
        "marble_panel": _make_mat("MarblePanel", (0.21, 0.155, 0.115), roughness=0.72),
        "velvet_green": _make_mat("VelvetGreen", (0.025, 0.118, 0.088), roughness=0.84, sheen=0.75),
        "velvet_green_dark": _make_mat("VelvetGreenDark", (0.012, 0.055, 0.044), roughness=0.88, sheen=0.70),
        "velvet_crimson": _make_mat("VelvetCrimson", (0.36, 0.022, 0.032), roughness=0.76, sheen=0.80),
        "velvet_crimson_dark": _make_mat("VelvetCrimsonDark", (0.16, 0.010, 0.016), roughness=0.82, sheen=0.70),
        "velvet_navy": _make_mat("VelvetNavy", (0.045, 0.058, 0.105), roughness=0.74, sheen=0.55),
        "velvet_cardinal": _make_mat("VelvetCardinal", (0.56, 0.055, 0.060), roughness=0.70, sheen=0.65),
        "velvet_royal_blue": _make_mat("VelvetRoyalBlue", (0.065, 0.105, 0.260), roughness=0.74, sheen=0.65),
        "velvet_black": _make_mat("VelvetBlack", (0.025, 0.024, 0.028), roughness=0.78, sheen=0.45),
        "ermine_cream": _make_mat("ErmineCream", (0.89, 0.84, 0.72), roughness=0.84, sheen=0.55),
        "ivory_silk": _make_mat("IvorySilk", (0.88, 0.83, 0.72), roughness=0.38, sheen=0.40, coat=0.10),
        "pastel_rose": _make_mat("PastelRose", (0.78, 0.62, 0.60), roughness=0.46, sheen=0.38),
        "pastel_champagne": _make_mat("PastelChampagne", (0.82, 0.74, 0.56), roughness=0.44, sheen=0.40),
        "pastel_blue": _make_mat("PastelBlue", (0.56, 0.64, 0.72), roughness=0.46, sheen=0.38),
        "pale_gold_brocade": _make_mat("PaleGoldBrocade", (0.76, 0.60, 0.28), roughness=0.38, metallic=0.48),
        "gold_metal": _make_mat("GoldMetal", (0.90, 0.68, 0.20), roughness=0.26, metallic=0.90),
        "crown_gold": _make_mat(
            "CrownGold",
            (0.96, 0.76, 0.22),
            roughness=0.20,
            metallic=0.94,
            emission_strength=0.48,
            emission_color=(1.0, 0.78, 0.28),
        ),
        "bronze_altar": _make_mat("BronzeAltar", (0.34, 0.23, 0.08), roughness=0.40, metallic=0.84),
        "wax_white": _make_mat("WaxWhite", (0.86, 0.80, 0.67), roughness=0.52, coat=0.08),
        "flame_amber": _make_mat(
            "FlameAmber",
            (1.0, 0.62, 0.14),
            roughness=0.18,
            emission_strength=4.5,
            emission_color=(1.0, 0.54, 0.10),
        ),
        "window_glow": _make_mat(
            "WindowGlow",
            (0.76, 0.80, 0.86),
            roughness=0.35,
            emission_strength=0.95,
            emission_color=(0.78, 0.82, 0.88),
        ),
        "skin_warm": _make_mat("SkinWarm", (0.72, 0.54, 0.41), roughness=0.56),
        "skin_fair": _make_mat("SkinFair", (0.83, 0.68, 0.56), roughness=0.54),
        "hair_dark": _make_mat("HairDark", (0.10, 0.075, 0.055), roughness=0.68),
        "hair_brown": _make_mat("HairBrown", (0.24, 0.15, 0.09), roughness=0.68),
        "hair_silver": _make_mat("HairSilver", (0.72, 0.70, 0.66), roughness=0.62),
        "white_plume": _make_mat("WhitePlume", (0.94, 0.92, 0.86), roughness=0.76, sheen=0.55),
        "dark_wood": _make_mat("DarkWood", (0.14, 0.095, 0.062), roughness=0.60, coat=0.15),
        "cream_tapestry": _make_mat("CreamTapestry", (0.82, 0.76, 0.62), roughness=0.78, sheen=0.35),
    }


# ---------------------------------------------------------------------------
# Low-level object & bmesh geometry builders
# ---------------------------------------------------------------------------

def assign_mat(obj: bpy.types.Object, mat: bpy.types.Material | None) -> bpy.types.Object:
    if mat is None:
        return obj
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)
    return obj


def set_smooth(obj: bpy.types.Object) -> bpy.types.Object:
    mesh = obj.data
    if isinstance(mesh, bpy.types.Mesh) and len(mesh.polygons) > 0:
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        mesh.update()
    return obj


def _finish_mesh(
    name: str,
    bm: bmesh.types.BMesh,
    location: Sequence[float],
    mat: bpy.types.Material | None,
    *,
    rotation_deg: Sequence[float] = (0.0, 0.0, 0.0),
    scale: Sequence[float] = (1.0, 1.0, 1.0),
    parent: bpy.types.Object | None = None,
    smooth: bool = True,
) -> bpy.types.Object:
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = (float(location[0]), float(location[1]), float(location[2]))
    obj.rotation_euler = tuple(math.radians(float(a)) for a in rotation_deg)
    obj.scale = (float(scale[0]), float(scale[1]), float(scale[2]))
    assign_mat(obj, mat)
    if smooth:
        set_smooth(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def new_root(
    name: str,
    location: Sequence[float] = (0.0, 0.0, 0.0),
    yaw_deg: float = 0.0,
    parent: bpy.types.Object | None = None,
) -> bpy.types.Object:
    root = bpy.data.objects.new(name, None)
    root.empty_display_type = "PLAIN_AXES"
    root.empty_display_size = 0.16
    bpy.context.collection.objects.link(root)
    root.location = (float(location[0]), float(location[1]), float(location[2]))
    root.rotation_euler = (0.0, 0.0, math.radians(float(yaw_deg)))
    if parent is not None:
        root.parent = parent
    return root


def add_box(
    name: str,
    size: Sequence[float],
    location: Sequence[float],
    mat: bpy.types.Material | None,
    rotation_deg: Sequence[float] = (0.0, 0.0, 0.0),
    parent: bpy.types.Object | None = None,
    bevel: float = 0.0,
) -> bpy.types.Object:
    sx, sy, sz = float(size[0]), float(size[1]), float(size[2])
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    smooth = False
    if bevel > 0.0:
        max_b = max(0.0, min(sx, sy, sz) * 0.42)
        bw = min(float(bevel), max_b)
        if bw > 1e-4:
            bmesh.ops.bevel(
                bm,
                geom=list(bm.edges),
                offset=bw,
                segments=2,
                profile=0.5,
                affect="EDGES",
                clamp_overlap=True,
            )
            smooth = True
    return _finish_mesh(name, bm, location, mat, rotation_deg=rotation_deg, parent=parent, smooth=smooth)


def add_cyl(
    name: str,
    radius: float,
    depth: float,
    location: Sequence[float],
    mat: bpy.types.Material | None,
    rotation_deg: Sequence[float] = (0.0, 0.0, 0.0),
    vertices: int = 24,
    parent: bpy.types.Object | None = None,
    smooth: bool = True,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=max(3, int(vertices)),
        radius1=float(radius),
        radius2=float(radius),
        depth=float(depth),
    )
    return _finish_mesh(name, bm, location, mat, rotation_deg=rotation_deg, parent=parent, smooth=smooth)


def add_cone(
    name: str,
    radius1: float,
    radius2: float,
    depth: float,
    location: Sequence[float],
    mat: bpy.types.Material | None,
    rotation_deg: Sequence[float] = (0.0, 0.0, 0.0),
    vertices: int = 24,
    parent: bpy.types.Object | None = None,
    smooth: bool = True,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=max(3, int(vertices)),
        radius1=max(0.0, float(radius1)),
        radius2=max(0.0, float(radius2)),
        depth=float(depth),
    )
    return _finish_mesh(name, bm, location, mat, rotation_deg=rotation_deg, parent=parent, smooth=smooth)


def add_sphere(
    name: str,
    radius: float,
    location: Sequence[float],
    mat: bpy.types.Material | None,
    scale: Sequence[float] = (1.0, 1.0, 1.0),
    rotation_deg: Sequence[float] = (0.0, 0.0, 0.0),
    parent: bpy.types.Object | None = None,
    smooth: bool = True,
    segments: int = 20,
    ring_count: int = 12,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(
        bm,
        u_segments=max(8, int(segments)),
        v_segments=max(6, int(ring_count)),
        radius=float(radius),
    )
    return _finish_mesh(
        name,
        bm,
        location,
        mat,
        rotation_deg=rotation_deg,
        scale=scale,
        parent=parent,
        smooth=smooth,
    )


def add_torus(
    name: str,
    major_radius: float,
    minor_radius: float,
    location: Sequence[float],
    mat: bpy.types.Material | None,
    rotation_deg: Sequence[float] = (0.0, 0.0, 0.0),
    parent: bpy.types.Object | None = None,
    smooth: bool = True,
    major_segments: int = 32,
    minor_segments: int = 12,
) -> bpy.types.Object:
    bm = bmesh.new()
    R = float(major_radius)
    r = float(minor_radius)
    maj = max(8, int(major_segments))
    mnr = max(6, int(minor_segments))
    rings: list[list[bmesh.types.BMVert]] = []
    for i in range(maj):
        theta = (2.0 * math.pi * i) / maj
        ct, st = math.cos(theta), math.sin(theta)
        ring = []
        for j in range(mnr):
            phi = (2.0 * math.pi * j) / mnr
            cp, sp = math.cos(phi), math.sin(phi)
            rad = R + r * cp
            ring.append(bm.verts.new((rad * ct, rad * st, r * sp)))
        rings.append(ring)
    for i in range(maj):
        ni = (i + 1) % maj
        for j in range(mnr):
            nj = (j + 1) % mnr
            bm.faces.new((rings[i][j], rings[ni][j], rings[ni][nj], rings[i][nj]))
    return _finish_mesh(name, bm, location, mat, rotation_deg=rotation_deg, parent=parent, smooth=smooth)


def add_limb(
    name: str,
    p0: Sequence[float],
    p1: Sequence[float],
    radius0: float,
    radius1: float | None = None,
    mat: bpy.types.Material | None = None,
    parent: bpy.types.Object | None = None,
    vertices: int = 14,
) -> bpy.types.Object | None:
    """Create a tapered cylinder cleanly oriented from p0 (radius0) to p1 (radius1)."""
    v0 = mathutils.Vector(p0)
    v1 = mathutils.Vector(p1)
    delta = v1 - v0
    length = delta.length
    if length < 1e-4:
        return None
    r0 = float(radius0)
    r1 = r0 if radius1 is None else float(radius1)
    mid = (v0 + v1) * 0.5
    quat = delta.normalized().to_track_quat("Z", "Y")
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=max(6, int(vertices)),
        radius1=r0,
        radius2=r1,
        depth=length,
    )
    obj = _finish_mesh(name, bm, mid, mat, parent=parent, smooth=True)
    obj.rotation_euler = quat.to_euler()
    return obj


def _catmull_rom_sample(points: list[mathutils.Vector], u: float) -> mathutils.Vector:
    n = len(points)
    if n == 1:
        return points[0].copy()
    if n == 2:
        return points[0].lerp(points[1], u)
    s = max(0.0, min(1.0, u)) * (n - 1)
    i = min(n - 2, int(s))
    t = s - i
    p1 = points[i]
    p2 = points[i + 1]
    p0 = points[i - 1] if i > 0 else p1 + (p1 - p2)
    p3 = points[i + 2] if i + 2 < n else p2 + (p2 - p1)
    t2 = t * t
    t3 = t2 * t
    return 0.5 * (
        (2.0 * p1)
        + (-p0 + p2) * t
        + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
        + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
    )


def _sample_scalar(values: Sequence[float] | float, u: float) -> float:
    if isinstance(values, (int, float)):
        return float(values)
    n = len(values)
    if n == 1:
        return float(values[0])
    s = max(0.0, min(1.0, u)) * (n - 1)
    i = min(n - 2, int(s))
    t = s - i
    return float(values[i]) * (1.0 - t) + float(values[i + 1]) * t


def add_drape_ribbon(
    name: str,
    spine_points: Sequence[Sequence[float]],
    widths: Sequence[float] | float,
    thickness: float,
    mat: bpy.types.Material | None,
    parent: bpy.types.Object | None = None,
    *,
    cross_segments: int = 7,
    length_subdiv: int = 3,
    camber: float = 0.04,
    normal_hint: Sequence[float] | None = None,
) -> bpy.types.Object:
    """Build a solid, smooth quad-strip cloth ribbon along a 3D spine curve.

    Uses a parallel-transport (Bishop) frame so horizontal trains, S-curved mantles,
    and vertical swagged curtains never twist or pinch. Pass normal_hint (e.g. (0,-1,0))
    for wall-hanging swagged curtains so the flat face aims toward the camera.
    """
    ctrl = [mathutils.Vector((float(p[0]), float(p[1]), float(p[2]))) for p in spine_points]
    if len(ctrl) < 2:
        raise ValueError(f"add_drape_ribbon('{name}') requires at least 2 spine points")

    n_len = max(2, (len(ctrl) - 1) * max(1, int(length_subdiv)) + 1)
    n_cross = max(2, int(cross_segments))
    half_t = max(0.002, float(thickness) * 0.5)

    pts: list[mathutils.Vector] = []
    w_vals: list[float] = []
    for i in range(n_len):
        u = i / float(n_len - 1)
        pts.append(_catmull_rom_sample(ctrl, u))
        w_vals.append(max(0.01, _sample_scalar(widths, u)))

    # Smooth tangents & parallel-transport side vector
    tangents: list[mathutils.Vector] = []
    for i in range(n_len):
        if i == 0:
            t = pts[1] - pts[0]
        elif i == n_len - 1:
            t = pts[-1] - pts[-2]
        else:
            t = pts[i + 1] - pts[i - 1]
        if t.length < 1e-6:
            t = mathutils.Vector((0.0, 1.0, 0.0))
        tangents.append(t.normalized())

    t0 = tangents[0]
    if normal_hint is not None:
        nh = mathutils.Vector((float(normal_hint[0]), float(normal_hint[1]), float(normal_hint[2])))
        if nh.length < 1e-6:
            nh = mathutils.Vector((0.0, 0.0, 1.0))
        nh.normalize()
        side = nh.cross(t0)
        if side.length < 1e-4:
            side = mathutils.Vector((1.0, 0.0, 0.0)).cross(t0)
        side.normalize()
    else:
        ref_up = mathutils.Vector((0.0, 0.0, 1.0))
        if abs(t0.dot(ref_up)) > 0.85:
            # Vertical curtain: spread ribbon width horizontally along world X (fallback Y)
            ref_side = mathutils.Vector((1.0, 0.0, 0.0))
            if abs(t0.dot(ref_side)) > 0.85:
                ref_side = mathutils.Vector((0.0, 1.0, 0.0))
            side = (ref_side - t0 * t0.dot(ref_side)).normalized()
        else:
            side = t0.cross(ref_up).normalized()

    sides: list[mathutils.Vector] = [side]
    normals: list[mathutils.Vector] = [side.cross(t0).normalized()]
    for i in range(1, n_len):
        prev_t = tangents[i - 1]
        cur_t = tangents[i]
        rot = prev_t.rotation_difference(cur_t)
        s = (rot @ sides[-1])
        s = (s - cur_t * cur_t.dot(s))
        if s.length < 1e-5:
            s = sides[-1]
        s.normalize()
        sides.append(s)
        normals.append(s.cross(cur_t).normalized())

    # Build closed quad-strip solid: top row (0..n_cross-1) + bottom row (reversed)
    verts: list[tuple[float, float, float]] = []
    ring_stride = n_cross * 2
    for i in range(n_len):
        p = pts[i]
        w = w_vals[i]
        s_vec = sides[i]
        n_vec = normals[i]
        top_pts = []
        bot_pts = []
        for j in range(n_cross):
            v = (j / float(n_cross - 1)) * 2.0 - 1.0  # -1..+1
            arch = camber * (1.0 - v * v) * w
            # Subtle soft drape fold along wide cloth
            fold = 0.0
            if n_cross >= 5:
                fold = 0.016 * w * math.cos(v * math.pi * 2.0) * (1.0 - abs(v) * 0.45)
            offset_lat = s_vec * (v * 0.5 * w)
            offset_nrm = n_vec * (arch + fold)
            top_pts.append(p + offset_lat + offset_nrm + n_vec * half_t)
            bot_pts.append(p + offset_lat + offset_nrm - n_vec * half_t)
        verts.extend((tp.x, tp.y, tp.z) for tp in top_pts)
        verts.extend((bp.x, bp.y, bp.z) for bp in reversed(bot_pts))

    faces: list[tuple[int, int, int, int]] = []
    for i in range(n_len - 1):
        base0 = i * ring_stride
        base1 = (i + 1) * ring_stride
        for k in range(ring_stride):
            nk = (k + 1) % ring_stride
            faces.append((base0 + k, base0 + nk, base1 + nk, base1 + k))

    # End caps (quad strips matching front & back edges)
    start_b = 0
    end_b = (n_len - 1) * ring_stride
    for j in range(n_cross - 1):
        t0_i = j
        t1_i = j + 1
        b0_i = ring_stride - 1 - j
        b1_i = ring_stride - 2 - j
        faces.append((start_b + t1_i, start_b + t0_i, start_b + b0_i, start_b + b1_i))
        faces.append((end_b + t0_i, end_b + t1_i, end_b + b1_i, end_b + b0_i))

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    assign_mat(obj, mat)
    set_smooth(obj)
    if parent is not None:
        obj.parent = parent
    return obj


# ---------------------------------------------------------------------------
# Sculpted headgear, props, and articulated human figure builders
# ---------------------------------------------------------------------------

def _add_headgear(
    name: str,
    head_pivot: bpy.types.Object,
    s: float,
    mats: dict[str, bpy.types.Material],
    hat_kind: str | None,
    plume: bool,
    trim_mat: bpy.types.Material,
) -> None:
    if hat_kind == "mitre":
        add_cyl(
            f"{name}_MitreBand",
            0.122 * s,
            0.048 * s,
            (0.0, 0.0, 0.145 * s),
            trim_mat,
            vertices=20,
            parent=head_pivot,
        )
        for tag, py, lean in (("F", 0.048 * s, -7.0), ("B", -0.048 * s, 7.0)):
            add_cone(
                f"{name}_MitrePeak_{tag}",
                0.118 * s,
                0.022 * s,
                0.28 * s,
                (0.0, py, 0.28 * s),
                mats["ivory_silk"],
                rotation_deg=(lean, 0.0, 0.0),
                vertices=16,
                parent=head_pivot,
            )
            add_box(
                f"{name}_MitreOrphrey_{tag}",
                (0.024 * s, 0.018 * s, 0.22 * s),
                (0.0, py + (0.042 * s if tag == "F" else -0.042 * s), 0.26 * s),
                trim_mat,
                parent=head_pivot,
                bevel=0.004 * s,
            )
        # Rear lappets
        for side, sx in (("L", -0.042 * s), ("R", 0.042 * s)):
            add_box(
                f"{name}_MitreLappet_{side}",
                (0.032 * s, 0.010 * s, 0.22 * s),
                (sx, -0.118 * s, 0.03 * s),
                trim_mat,
                rotation_deg=(8.0, 0.0, 0.0),
                parent=head_pivot,
            )

    elif hat_kind in ("bicorne", "plumed_hat"):
        brim_w = 0.205 * s if hat_kind == "bicorne" else 0.175 * s
        add_sphere(
            f"{name}_HatCrown",
            0.125 * s,
            (0.0, -0.008 * s, 0.138 * s),
            mats["velvet_black"],
            scale=(1.06, 1.02, 0.72),
            parent=head_pivot,
            segments=18,
            ring_count=10,
        )
        add_sphere(
            f"{name}_HatBrim",
            brim_w,
            (0.0, 0.012 * s, 0.172 * s),
            mats["velvet_black"],
            scale=(1.08 if hat_kind == "bicorne" else 0.96, 0.44, 0.46),
            rotation_deg=(-6.0, 0.0, 0.0),
            parent=head_pivot,
            segments=20,
            ring_count=10,
        )
        add_torus(
            f"{name}_HatTrim",
            0.118 * s,
            0.010 * s,
            (0.0, 0.0, 0.118 * s),
            trim_mat,
            parent=head_pivot,
            major_segments=24,
            minor_segments=8,
        )
        # Front cockade
        add_cyl(
            f"{name}_Cockade",
            0.028 * s,
            0.016 * s,
            (0.0, 0.095 * s, 0.176 * s),
            mats["velvet_crimson"],
            rotation_deg=(82.0, 0.0, 0.0),
            vertices=14,
            parent=head_pivot,
        )
        if plume or hat_kind == "plumed_hat":
            for idx, (ox, oy, oz, sc_z) in enumerate((
                (0.0, 0.018 * s, 0.285 * s, 1.55),
                (-0.045 * s, 0.004 * s, 0.268 * s, 1.32),
                (0.045 * s, 0.004 * s, 0.268 * s, 1.32),
            )):
                add_sphere(
                    f"{name}_Plume_{idx}",
                    0.056 * s,
                    (ox, oy, oz),
                    mats["white_plume"],
                    scale=(0.68, 0.85, sc_z),
                    rotation_deg=(-12.0, ox * 140.0, 0.0),
                    parent=head_pivot,
                    segments=14,
                    ring_count=8,
                )

    elif hat_kind == "diadem":
        add_torus(
            f"{name}_DiademBand",
            0.108 * s,
            0.012 * s,
            (0.0, 0.005 * s, 0.120 * s),
            trim_mat,
            rotation_deg=(-12.0, 0.0, 0.0),
            parent=head_pivot,
            major_segments=24,
            minor_segments=8,
        )
        for i in range(-2, 3):
            ang = math.radians(i * 22.0)
            px = math.sin(ang) * 0.106 * s
            py = math.cos(ang) * 0.106 * s + 0.005 * s
            pz = 0.145 * s + (2 - abs(i)) * 0.012 * s
            add_sphere(
                f"{name}_DiademPearl_{i+2}",
                (0.016 - abs(i) * 0.002) * s,
                (px, py, pz),
                mats["ivory_silk"],
                parent=head_pivot,
                segments=10,
                ring_count=8,
            )

    elif hat_kind == "cardinal_cap":
        add_cyl(
            f"{name}_CardinalBrim",
            0.145 * s,
            0.022 * s,
            (0.0, 0.0, 0.125 * s),
            mats["velvet_cardinal"],
            vertices=20,
            parent=head_pivot,
        )
        add_sphere(
            f"{name}_CardinalCrown",
            0.108 * s,
            (0.0, -0.004 * s, 0.155 * s),
            mats["velvet_cardinal"],
            scale=(1.0, 1.0, 0.65),
            parent=head_pivot,
            segments=16,
            ring_count=8,
        )
        add_sphere(
            f"{name}_CardinalTuft",
            0.024 * s,
            (0.0, -0.004 * s, 0.228 * s),
            mats["velvet_cardinal"],
            parent=head_pivot,
            segments=10,
            ring_count=6,
        )

    elif hat_kind == "zucchetto":
        add_sphere(
            f"{name}_Zucchetto",
            0.098 * s,
            (0.0, -0.010 * s, 0.126 * s),
            mats["ivory_silk"],
            scale=(1.02, 1.04, 0.42),
            parent=head_pivot,
            segments=16,
            ring_count=8,
        )

    elif hat_kind == "bonnet":
        add_sphere(
            f"{name}_BonnetBody",
            0.126 * s,
            (0.0, -0.022 * s, 0.118 * s),
            mats["ivory_silk"],
            scale=(1.06, 1.12, 0.84),
            parent=head_pivot,
            segments=16,
            ring_count=10,
        )
        add_torus(
            f"{name}_BonnetRibbon",
            0.118 * s,
            0.014 * s,
            (0.0, 0.036 * s, 0.110 * s),
            mats["pastel_champagne"],
            rotation_deg=(58.0, 0.0, 0.0),
            parent=head_pivot,
            major_segments=22,
            minor_segments=8,
        )


def _add_arm_pose(
    name: str,
    torso_pivot: bpy.types.Object,
    s: float,
    arm_pose: str,
    arm_mat: bpy.types.Material,
    skin_mat: bpy.types.Material,
    cuff_mat: bpy.types.Material,
    shoulder_x: float,
    shoulder_z: float,
) -> tuple[tuple[float, float, float], tuple[float, float, float]]:
    """Build articulated upper/lower arms and hands; return local (L_hand, R_hand) in torso_pivot."""
    if arm_pose == "hands_clasped":
        l_elbow = (-shoulder_x * 0.92, 0.15 * s, shoulder_z - 0.24 * s)
        r_elbow = (shoulder_x * 0.92, 0.15 * s, shoulder_z - 0.24 * s)
        l_hand = (-0.032 * s, 0.26 * s, shoulder_z - 0.08 * s)
        r_hand = (0.032 * s, 0.26 * s, shoulder_z - 0.08 * s)
    elif arm_pose == "holding_cushion":
        l_elbow = (-shoulder_x * 0.95, 0.12 * s, shoulder_z - 0.27 * s)
        r_elbow = (shoulder_x * 0.95, 0.12 * s, shoulder_z - 0.27 * s)
        l_hand = (-0.12 * s, 0.31 * s, shoulder_z - 0.19 * s)
        r_hand = (0.12 * s, 0.31 * s, shoulder_z - 0.19 * s)
    elif arm_pose == "holding_staff":
        l_elbow = (-shoulder_x * 1.02, 0.03 * s, shoulder_z - 0.29 * s)
        l_hand = (-shoulder_x * 0.92, 0.10 * s, shoulder_z - 0.49 * s)
        r_elbow = (shoulder_x * 1.00, 0.14 * s, shoulder_z - 0.26 * s)
        r_hand = (shoulder_x * 0.88, 0.29 * s, shoulder_z - 0.12 * s)
    elif arm_pose == "train_lift":
        l_elbow = (-shoulder_x * 0.98, 0.18 * s, shoulder_z - 0.24 * s)
        r_elbow = (shoulder_x * 0.98, 0.18 * s, shoulder_z - 0.24 * s)
        l_hand = (-0.12 * s, 0.39 * s, shoulder_z - 0.17 * s)
        r_hand = (0.12 * s, 0.39 * s, shoulder_z - 0.17 * s)
    elif arm_pose == "arm_across_chest":
        l_elbow = (-shoulder_x * 1.00, 0.04 * s, shoulder_z - 0.29 * s)
        l_hand = (-shoulder_x * 0.92, 0.12 * s, shoulder_z - 0.48 * s)
        r_elbow = (shoulder_x * 0.96, 0.14 * s, shoulder_z - 0.26 * s)
        r_hand = (-0.06 * s, 0.19 * s, shoulder_z - 0.12 * s)
    elif arm_pose == "blessing":
        l_elbow = (-shoulder_x * 0.96, 0.10 * s, shoulder_z - 0.26 * s)
        l_hand = (-0.08 * s, 0.22 * s, shoulder_z - 0.26 * s)
        r_elbow = (shoulder_x * 1.02, 0.16 * s, shoulder_z - 0.12 * s)
        r_hand = (shoulder_x * 0.72, 0.32 * s, shoulder_z + 0.12 * s)
    elif arm_pose in ("lap", "leaning"):
        fwd = 0.28 * s if arm_pose == "leaning" else 0.22 * s
        dz = -0.26 * s if arm_pose == "leaning" else -0.32 * s
        l_elbow = (-shoulder_x * 0.94, 0.10 * s, shoulder_z - 0.24 * s)
        r_elbow = (shoulder_x * 0.94, 0.10 * s, shoulder_z - 0.24 * s)
        l_hand = (-0.08 * s, fwd, shoulder_z + dz)
        r_hand = (0.08 * s, fwd, shoulder_z + dz)
    else:  # "rest"
        l_elbow = (-shoulder_x * 1.00, 0.01 * s, shoulder_z - 0.27 * s)
        r_elbow = (shoulder_x * 1.00, 0.01 * s, shoulder_z - 0.27 * s)
        l_hand = (-shoulder_x * 0.92, 0.09 * s, shoulder_z - 0.49 * s)
        r_hand = (shoulder_x * 0.92, 0.09 * s, shoulder_z - 0.49 * s)

    for side, sx, elb, hnd in (("L", -shoulder_x, l_elbow, l_hand), ("R", shoulder_x, r_elbow, r_hand)):
        sh = (sx, 0.0, shoulder_z)
        add_sphere(f"{name}_Shoulder_{side}", 0.048 * s, sh, arm_mat, parent=torso_pivot, segments=12, ring_count=8)
        add_limb(f"{name}_UpperArm_{side}", sh, elb, 0.046 * s, 0.038 * s, arm_mat, parent=torso_pivot, vertices=12)
        add_limb(f"{name}_ForeArm_{side}", elb, hnd, 0.037 * s, 0.031 * s, arm_mat, parent=torso_pivot, vertices=12)
        add_sphere(f"{name}_Cuff_{side}", 0.032 * s, hnd, cuff_mat, scale=(1.0, 1.0, 0.55), parent=torso_pivot, segments=10, ring_count=6)
        add_sphere(f"{name}_Hand_{side}", 0.030 * s, (hnd[0], hnd[1] + 0.022 * s, hnd[2]), skin_mat, scale=(0.82, 1.15, 0.72), parent=torso_pivot, segments=10, ring_count=6)

    return l_hand, r_hand


def _add_prop(
    name: str,
    root: bpy.types.Object,
    torso_pivot: bpy.types.Object,
    s: float,
    mats: dict[str, bpy.types.Material],
    prop: str | None,
    l_hand: tuple[float, float, float],
    r_hand: tuple[float, float, float],
) -> None:
    if prop == "staff":
        hx = r_hand[0]
        hy = r_hand[1] + 0.02 * s
        add_cyl(f"{name}_Staff", 0.015 * s, 1.88 * s, (hx, hy, 0.94 * s), mats["gold_metal"], vertices=12, parent=root)
        add_sphere(f"{name}_StaffFinial", 0.036 * s, (hx, hy, 1.90 * s), mats["crown_gold"], parent=root, segments=12, ring_count=8)
    elif prop == "crozier":
        hx = r_hand[0]
        hy = r_hand[1] + 0.02 * s
        add_cyl(f"{name}_CrozierShaft", 0.016 * s, 1.96 * s, (hx, hy, 0.98 * s), mats["gold_metal"], vertices=12, parent=root)
        add_torus(
            f"{name}_CrozierHook",
            0.095 * s,
            0.016 * s,
            (hx, hy + 0.045 * s, 2.02 * s),
            mats["crown_gold"],
            rotation_deg=(0.0, 90.0, 0.0),
            parent=root,
            major_segments=22,
            minor_segments=8,
        )
        add_sphere(f"{name}_CrozierKnob", 0.030 * s, (hx, hy, 1.90 * s), mats["crown_gold"], parent=root, segments=12, ring_count=8)
    elif prop == "cushion":
        cx = (l_hand[0] + r_hand[0]) * 0.5
        cy = (l_hand[1] + r_hand[1]) * 0.5 + 0.04 * s
        cz = (l_hand[2] + r_hand[2]) * 0.5 + 0.04 * s
        add_box(f"{name}_Cushion", (0.28 * s, 0.24 * s, 0.075 * s), (cx, cy, cz), mats["velvet_crimson"], parent=torso_pivot, bevel=0.022 * s)
        add_box(f"{name}_CushionTrim", (0.295 * s, 0.255 * s, 0.016 * s), (cx, cy, cz), mats["gold_metal"], parent=torso_pivot, bevel=0.004 * s)
        add_sphere(f"{name}_CushionOrb", 0.052 * s, (cx, cy, cz + 0.08 * s), mats["crown_gold"], parent=torso_pivot, segments=14, ring_count=8)
        add_box(f"{name}_CushionCrossV", (0.012 * s, 0.012 * s, 0.055 * s), (cx, cy, cz + 0.145 * s), mats["crown_gold"], parent=torso_pivot)
        add_box(f"{name}_CushionCrossH", (0.038 * s, 0.012 * s, 0.012 * s), (cx, cy, cz + 0.152 * s), mats["crown_gold"], parent=torso_pivot)
    elif prop == "candle":
        hx, hy, hz = r_hand[0], r_hand[1] + 0.02 * s, r_hand[2]
        add_cyl(f"{name}_CandleStick", 0.014 * s, 0.56 * s, (hx, hy, hz + 0.26 * s), mats["wax_white"], vertices=12, parent=torso_pivot)
        add_cone(f"{name}_CandleFlame", 0.015 * s, 0.002 * s, 0.065 * s, (hx, hy, hz + 0.57 * s), mats["flame_amber"], vertices=10, parent=torso_pivot)
    elif prop == "scroll":
        hx, hy, hz = r_hand[0], r_hand[1] + 0.025 * s, r_hand[2] + 0.01 * s
        add_cyl(f"{name}_Scroll", 0.024 * s, 0.22 * s, (hx, hy, hz), mats["ivory_silk"], rotation_deg=(78.0, 12.0, 0.0), vertices=12, parent=torso_pivot)


def _add_head_and_hair(
    name: str,
    head_pivot: bpy.types.Object,
    s: float,
    mats: dict[str, bpy.types.Material],
    skin_mat: bpy.types.Material,
    hair_mat: bpy.types.Material,
    *,
    is_female: bool = False,
) -> None:
    add_sphere(
        f"{name}_Head",
        0.106 * s,
        (0.0, 0.0, 0.045 * s),
        skin_mat,
        scale=(0.90, 0.98, 1.15),
        parent=head_pivot,
        segments=18,
        ring_count=12,
    )
    # Subtle nose bridge facing +Y for crisp side-profile silhouettes
    add_cone(
        f"{name}_Nose",
        0.020 * s,
        0.006 * s,
        0.052 * s,
        (0.0, 0.104 * s, 0.042 * s),
        skin_mat,
        rotation_deg=(-78.0, 0.0, 0.0),
        vertices=10,
        parent=head_pivot,
    )
    # Sculpted hair cap
    add_sphere(
        f"{name}_HairCap",
        0.112 * s,
        (0.0, -0.020 * s, 0.072 * s),
        hair_mat,
        scale=(0.96, 1.02, 0.94),
        parent=head_pivot,
        segments=16,
        ring_count=10,
    )
    if is_female:
        add_sphere(
            f"{name}_Chignon",
            0.062 * s,
            (0.0, -0.112 * s, 0.065 * s),
            hair_mat,
            scale=(1.05, 0.88, 0.95),
            parent=head_pivot,
            segments=12,
            ring_count=8,
        )


def add_figure(
    name: str,
    location: Sequence[float],
    yaw_deg: float,
    mats: dict[str, bpy.types.Material],
    robe_mat: bpy.types.Material,
    *,
    height: float = 1.75,
    style: str = "male_court",
    cloak_mat: bpy.types.Material | None = None,
    sash_mat: bpy.types.Material | None = None,
    trim_mat: bpy.types.Material | None = None,
    hair_mat: bpy.types.Material | None = None,
    hat_kind: str | None = None,
    plume: bool = False,
    stocking_mat: bpy.types.Material | None = None,
    prop: str | None = None,
    lean_deg: float = 0.0,
    head_pitch_deg: float = 0.0,
    head_yaw_deg: float = 0.0,
    arm_pose: str = "rest",
) -> bpy.types.Object:
    """Create a sculpted, completely static articulated human figure rooted at z=0 facing local +Y."""
    root = new_root(name, location=location, yaw_deg=yaw_deg)
    s = float(height) / 1.75
    t_mat = trim_mat if trim_mat is not None else mats["gold_metal"]
    h_mat = hair_mat if hair_mat is not None else mats["hair_dark"]
    is_female = style == "empire_gown"
    skin_mat = mats["skin_fair"] if is_female else mats["skin_warm"]
    cuff_mat = mats["ivory_silk"] if style in ("male_court", "clergy_robe", "choir_surplice") else robe_mat

    if style == "child":
        # Compact child silhouette (e.g. little Prince Napoleon-Charles)
        hip_z = 0.72 * s
        leg_mat = stocking_mat if stocking_mat is not None else mats["ivory_silk"]
        for side, sx in (("L", -0.09 * s), ("R", 0.09 * s)):
            add_box(f"{name}_Shoe_{side}", (0.08 * s, 0.14 * s, 0.06 * s), (sx, 0.03 * s, 0.03 * s), mats["velvet_black"], parent=root, bevel=0.015 * s)
            add_limb(f"{name}_Leg_{side}", (sx, 0.0, 0.05 * s), (sx, 0.0, hip_z), 0.058 * s, 0.072 * s, leg_mat, parent=root)
        torso_pivot = new_root(f"{name}_TorsoPivot", (0.0, 0.0, hip_z), parent=root)
        torso_pivot.rotation_euler = (math.radians(-lean_deg), 0.0, 0.0)
        add_cone(f"{name}_Tunic", 0.19 * s, 0.16 * s, 0.60 * s, (0.0, 0.0, 0.30 * s), robe_mat, vertices=18, parent=torso_pivot)
        if sash_mat is not None:
            add_torus(f"{name}_Sash", 0.168 * s, 0.028 * s, (0.0, 0.0, 0.12 * s), sash_mat, parent=torso_pivot, major_segments=20, minor_segments=8)
        shoulder_x, shoulder_z = 0.19 * s, 0.56 * s
        l_hand, r_hand = _add_arm_pose(name, torso_pivot, s * 0.92, arm_pose, robe_mat, skin_mat, cuff_mat, shoulder_x / 0.92, shoulder_z / 0.92)
        add_cyl(f"{name}_Neck", 0.060 * s, 0.11 * s, (0.0, 0.0, 0.67 * s), skin_mat, vertices=14, parent=torso_pivot)
        head_pivot = new_root(f"{name}_HeadPivot", (0.0, 0.0, 0.72 * s), parent=torso_pivot)
        head_pivot.rotation_euler = (math.radians(head_pitch_deg), 0.0, math.radians(head_yaw_deg))
        _add_head_and_hair(name, head_pivot, s * 1.24, mats, skin_mat, h_mat, is_female=False)
        if hat_kind is not None:
            _add_headgear(name, head_pivot, s * 1.24, mats, hat_kind, plume, t_mat)
        _add_prop(name, root, torso_pivot, s, mats, prop, l_hand, r_hand)
        return root

    # Adult waist/hip pivot
    hip_z = 0.90 * s
    torso_pivot = new_root(f"{name}_TorsoPivot", (0.0, 0.0, hip_z), parent=root)
    torso_pivot.rotation_euler = (math.radians(-lean_deg), 0.0, 0.0)

    if style == "empire_gown":
        # Sculpted pleated high-waisted Empire skirt flaring gracefully to floor
        add_cone(
            f"{name}_SkirtLower",
            0.295 * s,
            0.165 * s,
            1.12 * s,
            (0.0, -0.020 * s, 0.56 * s),
            robe_mat,
            vertices=24,
            parent=root,
        )
        # Subtle back drapery volume
        add_sphere(
            f"{name}_SkirtBustle",
            0.185 * s,
            (0.0, -0.075 * s, 0.62 * s),
            robe_mat,
            scale=(1.05, 0.92, 2.35),
            parent=root,
            segments=16,
            ring_count=10,
        )
        add_cone(
            f"{name}_Bodice",
            0.140 * s,
            0.160 * s,
            0.30 * s,
            (0.0, 0.0, 0.34 * s),
            robe_mat,
            vertices=20,
            parent=torso_pivot,
        )
        add_torus(
            f"{name}_EmpireBelt",
            0.146 * s,
            0.015 * s,
            (0.0, 0.0, 0.25 * s),
            sash_mat if sash_mat is not None else t_mat,
            parent=torso_pivot,
            major_segments=22,
            minor_segments=8,
        )
        add_torus(
            f"{name}_CollarRuff",
            0.098 * s,
            0.020 * s,
            (0.0, -0.008 * s, 0.49 * s),
            mats["ivory_silk"],
            parent=torso_pivot,
            major_segments=20,
            minor_segments=8,
        )
        shoulder_x, shoulder_z = 0.168 * s, 0.45 * s
        arm_mat = skin_mat if arm_pose != "rest" else robe_mat
        # Puffed short silk sleeves
        for side, sx in (("L", -shoulder_x), ("R", shoulder_x)):
            add_sphere(f"{name}_PuffSleeve_{side}", 0.064 * s, (sx, 0.0, shoulder_z), robe_mat, scale=(0.95, 1.0, 0.90), parent=torso_pivot, segments=14, ring_count=8)

    elif style in ("clergy_robe", "choir_surplice"):
        # Full-length cassock
        add_cone(
            f"{name}_Cassock",
            0.275 * s,
            0.178 * s,
            1.28 * s,
            (0.0, 0.0, 0.64 * s),
            robe_mat,
            vertices=22,
            parent=root,
        )
        if style == "choir_surplice":
            add_cone(
                f"{name}_Surplice",
                0.265 * s,
                0.195 * s,
                0.76 * s,
                (0.0, 0.0, 0.12 * s),
                mats["ivory_silk"],
                vertices=22,
                parent=torso_pivot,
            )
            shoulder_x, shoulder_z = 0.195 * s, 0.46 * s
            arm_mat = mats["ivory_silk"]
        else:
            add_cone(
                f"{name}_VestmentTorso",
                0.192 * s,
                0.205 * s,
                0.50 * s,
                (0.0, 0.0, 0.25 * s),
                robe_mat,
                vertices=20,
                parent=torso_pivot,
            )
            # Center gold stole/orphrey strip
            add_box(
                f"{name}_Stole",
                (0.068 * s, 0.025 * s, 1.12 * s),
                (0.0, 0.198 * s, 0.02 * s),
                t_mat,
                parent=torso_pivot,
                bevel=0.008 * s,
            )
            shoulder_x, shoulder_z = 0.200 * s, 0.46 * s
            arm_mat = robe_mat
        add_torus(
            f"{name}_Amice",
            0.145 * s,
            0.032 * s,
            (0.0, -0.008 * s, 0.49 * s),
            t_mat if style == "clergy_robe" else mats["ivory_silk"],
            parent=torso_pivot,
            major_segments=22,
            minor_segments=8,
        )

    else:  # "male_court" (compact outer half-width <= 0.255 * s so R1/R2 keep Shot 04 corridor clear!)
        leg_mat = stocking_mat if stocking_mat is not None else robe_mat
        for side, sx in (("L", -0.095 * s), ("R", 0.095 * s)):
            add_box(
                f"{name}_Shoe_{side}",
                (0.088 * s, 0.18 * s, 0.065 * s),
                (sx, 0.042 * s, 0.032 * s),
                mats["velvet_black"],
                parent=root,
                bevel=0.016 * s,
            )
            # Calf (stocking color) & thigh (breeches)
            add_limb(f"{name}_Calf_{side}", (sx, 0.0, 0.05 * s), (sx, 0.01 * s, 0.48 * s), 0.052 * s, 0.062 * s, leg_mat, parent=root)
            add_limb(f"{name}_Thigh_{side}", (sx, 0.01 * s, 0.46 * s), (sx, 0.0, hip_z + 0.02 * s), 0.066 * s, 0.078 * s, robe_mat, parent=root)
        # Sculpted nipped-waist torso + coat tails sweeping behind (-Y)
        add_cone(
            f"{name}_CoatTorso",
            0.155 * s,
            0.185 * s,
            0.50 * s,
            (0.0, 0.0, 0.25 * s),
            robe_mat,
            vertices=18,
            parent=torso_pivot,
        )
        add_sphere(
            f"{name}_Chest",
            0.172 * s,
            (0.0, 0.012 * s, 0.37 * s),
            robe_mat,
            scale=(1.08, 0.72, 0.68),
            parent=torso_pivot,
            segments=16,
            ring_count=10,
        )
        add_box(
            f"{name}_CoatTails",
            (0.28 * s, 0.085 * s, 0.44 * s),
            (0.0, -0.14 * s, -0.14 * s),
            robe_mat,
            rotation_deg=(10.0, 0.0, 0.0),
            parent=torso_pivot,
            bevel=0.02 * s,
        )
        # High embroidered collar & crisp shirt front
        add_cyl(f"{name}_Collar", 0.086 * s, 0.068 * s, (0.0, -0.005 * s, 0.515 * s), t_mat, vertices=16, parent=torso_pivot)
        add_box(f"{name}_Cravat", (0.072 * s, 0.042 * s, 0.24 * s), (0.0, 0.128 * s, 0.36 * s), mats["ivory_silk"], parent=torso_pivot, bevel=0.012 * s)
        # Gold epaulets (compact so width stays sleek)
        shoulder_x, shoulder_z = 0.196 * s, 0.465 * s
        for side, sx in (("L", -shoulder_x), ("R", shoulder_x)):
            add_sphere(f"{name}_Epaulet_{side}", 0.046 * s, (sx, 0.0, shoulder_z + 0.022 * s), t_mat, scale=(1.05, 1.35, 0.55), parent=torso_pivot, segments=12, ring_count=8)
        if sash_mat is not None:
            add_torus(
                f"{name}_Sash",
                0.165 * s,
                0.024 * s,
                (0.0, 0.005 * s, 0.24 * s),
                sash_mat,
                rotation_deg=(12.0, 38.0, 0.0),
                parent=torso_pivot,
                major_segments=22,
                minor_segments=8,
            )
        arm_mat = robe_mat

    # Optional flowing sculpted cloak behind torso (kept narrow at shoulders to honor corridors)
    if cloak_mat is not None:
        spine = [
            (0.0, -0.10 * s, 0.47 * s),
            (0.0, -0.19 * s, 0.18 * s),
            (0.0, -0.25 * s, -0.22 * s),
            (0.0, -0.32 * s, -0.76 * s),
        ]
        add_drape_ribbon(
            f"{name}_Cloak",
            spine,
            widths=(0.35 * s, 0.39 * s, 0.43 * s, 0.46 * s),
            thickness=0.024 * s,
            mat=cloak_mat,
            parent=torso_pivot,
            cross_segments=5,
            length_subdiv=2,
            camber=0.06,
        )

    l_hand, r_hand = _add_arm_pose(name, torso_pivot, s, arm_pose, arm_mat, skin_mat, cuff_mat, shoulder_x, shoulder_z)

    # Neck & head pivot
    add_cyl(f"{name}_Neck", 0.056 * s, 0.12 * s, (0.0, 0.0, 0.545 * s), skin_mat, vertices=14, parent=torso_pivot)
    head_pivot = new_root(f"{name}_HeadPivot", (0.0, 0.0, 0.615 * s), parent=torso_pivot)
    head_pivot.rotation_euler = (math.radians(head_pitch_deg), 0.0, math.radians(head_yaw_deg))
    _add_head_and_hair(name, head_pivot, s, mats, skin_mat, h_mat, is_female=is_female)
    if hat_kind is not None:
        _add_headgear(name, head_pivot, s, mats, hat_kind, plume, t_mat)

    _add_prop(name, root, torso_pivot, s, mats, prop, l_hand, r_hand)
    return root


def add_seated_figure(
    name: str,
    location: Sequence[float],
    yaw_deg: float,
    mats: dict[str, bpy.types.Material],
    robe_mat: bpy.types.Material,
    *,
    height: float = 1.65,
    chair_mat: bpy.types.Material | None = None,
    hair_mat: bpy.types.Material | None = None,
    hat_kind: str | None = None,
    arm_pose: str = "lap",
    cloak_mat: bpy.types.Material | None = None,
) -> bpy.types.Object:
    """Create a sculpted static seated figure (with optional carved chair), rooted at z=0 facing local +Y."""
    root = new_root(name, location=location, yaw_deg=yaw_deg)
    s = float(height) / 1.65
    h_mat = hair_mat if hair_mat is not None else mats["hair_dark"]
    skin_mat = mats["skin_fair"] if hat_kind in ("diadem", "bonnet") else mats["skin_warm"]
    seat_z = 0.46 * s

    if chair_mat is not None:
        add_box(f"{name}_ChairSeat", (0.48 * s, 0.46 * s, 0.075 * s), (0.0, 0.04 * s, seat_z - 0.035 * s), chair_mat, parent=root, bevel=0.015 * s)
        add_box(f"{name}_ChairBack", (0.46 * s, 0.065 * s, 0.62 * s), (0.0, -0.18 * s, seat_z + 0.30 * s), chair_mat, rotation_deg=(-6.0, 0.0, 0.0), parent=root, bevel=0.015 * s)
        add_torus(f"{name}_ChairCrest", 0.14 * s, 0.020 * s, (0.0, -0.20 * s, seat_z + 0.62 * s), mats["gold_metal"], rotation_deg=(90.0, 0.0, 0.0), parent=root, major_segments=18, minor_segments=8)
        for sx in (-0.20 * s, 0.20 * s):
            for sy in (-0.15 * s, 0.22 * s):
                add_cyl(f"{name}_ChairLeg_{sx:.2f}_{sy:.2f}", 0.024 * s, seat_z - 0.04 * s, (sx, sy, (seat_z - 0.04 * s) * 0.5), mats["gold_metal"], vertices=10, parent=root)

    # Lower body drape / thighs + calves (tucked neatly within y <= 0.36*s so knees clear parapets)
    add_box(f"{name}_ThighDrape", (0.32 * s, 0.34 * s, 0.17 * s), (0.0, 0.11 * s, seat_z + 0.05 * s), robe_mat, parent=root, bevel=0.05 * s)
    add_cone(f"{name}_LowerSkirt", 0.20 * s, 0.16 * s, seat_z + 0.06 * s, (0.0, 0.19 * s, (seat_z + 0.04 * s) * 0.5), robe_mat, vertices=18, parent=root)

    lean = 10.0 if arm_pose == "leaning" else 0.0
    torso_pivot = new_root(f"{name}_TorsoPivot", (0.0, -0.02 * s, seat_z + 0.10 * s), parent=root)
    torso_pivot.rotation_euler = (math.radians(-lean), 0.0, 0.0)

    add_cone(f"{name}_Torso", 0.165 * s, 0.185 * s, 0.48 * s, (0.0, 0.0, 0.24 * s), robe_mat, vertices=18, parent=torso_pivot)
    add_sphere(f"{name}_Chest", 0.172 * s, (0.0, 0.01 * s, 0.36 * s), robe_mat, scale=(1.06, 0.72, 0.65), parent=torso_pivot, segments=14, ring_count=8)
    add_torus(f"{name}_Collar", 0.115 * s, 0.022 * s, (0.0, -0.005 * s, 0.48 * s), mats["ivory_silk"], parent=torso_pivot, major_segments=18, minor_segments=8)

    if cloak_mat is not None:
        spine = [
            (0.0, -0.09 * s, 0.44 * s),
            (0.0, -0.17 * s, 0.22 * s),
            (0.0, -0.22 * s, -0.05 * s),
        ]
        add_drape_ribbon(
            f"{name}_SeatedCloak",
            spine,
            widths=(0.40 * s, 0.46 * s, 0.50 * s),
            thickness=0.024 * s,
            mat=cloak_mat,
            parent=torso_pivot,
            cross_segments=5,
            length_subdiv=2,
            camber=0.05,
        )

    shoulder_x, shoulder_z = 0.188 * s, 0.43 * s
    _add_arm_pose(name, torso_pivot, s, arm_pose, robe_mat, skin_mat, mats["ivory_silk"], shoulder_x, shoulder_z)

    add_cyl(f"{name}_Neck", 0.055 * s, 0.11 * s, (0.0, 0.0, 0.525 * s), skin_mat, vertices=12, parent=torso_pivot)
    head_pivot = new_root(f"{name}_HeadPivot", (0.0, 0.0, 0.595 * s), parent=torso_pivot)
    _add_head_and_hair(name, head_pivot, s, mats, skin_mat, h_mat, is_female=hat_kind in ("diadem", "bonnet"))
    if hat_kind is not None:
        _add_headgear(name, head_pivot, s, mats, hat_kind, False, mats["gold_metal"])

    return root
