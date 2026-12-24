"""Notre-Dame de Paris choir architecture, High Altar, drapes, and packed balconies.

Matches Jacques-Louis David's *Coronation of Napoleon* (1804) in metric Z-up coordinates:
- Floor z = 0.0, Y-forward toward choir back wall (y ~ 7.8m), X-right toward High Altar.
- Zero meshes inside any reserved camera corridor:
  * Shot 01 & 02 sweep zone: x in [-3.8, 2.2], y in [-2.9, -0.7]
  * Shot 04 foreground-wipe corridor: x in [1.48, 2.38], y in [-6.2, -0.6]
  * Shot 03 high-crane corridor: x in [0.6, 4.3], y in [-4.4, -2.2], z in [1.7, 5.5]
"""

from __future__ import annotations

import math

import bmesh
import bpy

import scene_kit as sk


def _build_dais_tier_mesh(
    name: str,
    center: tuple[float, float],
    radius: float,
    z_bottom: float,
    z_top: float,
    rect_xmax: float,
    rect_ymin: float,
    rect_ymax: float,
    mat: bpy.types.Material,
    gold_mat: bpy.types.Material,
    parent: bpy.types.Object,
) -> bpy.types.Object:
    """Build a single unified D-shaped curved sanctuary step + flush right altar apron (zero Z-fighting)."""
    cx, cy = center
    r = float(radius)
    # Find angle where circle enters y=rect_ymin on the +X side, and y=rect_ymax on the +X side
    dy_min = max(-r, min(r, rect_ymin - cy))
    dy_max = max(-r, min(r, rect_ymax - cy))
    ang_min = math.asin(dy_min / r)  # angle on +X side where y == rect_ymin
    ang_max = math.asin(dy_max / r)  # angle on +X side where y == rect_ymax

    # Trace CCW contour starting from (rect_xmax, rect_ymin)
    pts_2d: list[tuple[float, float]] = [(rect_xmax, rect_ymin)]
    # Straight back along y=rect_ymin to circle intersection (only if circle doesn't cover rect_ymin)
    x_int_min = cx + math.cos(ang_min) * r
    if rect_ymin > cy - r:
        pts_2d.append((x_int_min, rect_ymin))
        # Walk CCW? No: to keep left/front circle facing -X and -Y, go clockwise along bottom?
        # Let's simply walk CCW around the whole exterior:
        # 1) (rect_xmax, rect_ymin) -> (rect_xmax, rect_ymax) -> (cx, rect_ymax)
        # 2) curve around top/left/bottom from ang_max -> pi/2 -> pi -> 3pi/2 -> 2pi+ang_min
        # 3) straight from (x_int_min, rect_ymin) back to (rect_xmax, rect_ymin)
        pts_2d = [
            (rect_xmax, rect_ymin),
            (rect_xmax, rect_ymax),
        ]
        # Top edge to circle intersection on +X if rect_ymax <= cy + r
        if rect_ymax < cy + r:
            x_int_max = cx + math.cos(ang_max) * r
            pts_2d.append((x_int_max, rect_ymax))
            start_ang = ang_max
            end_ang = 2.0 * math.pi + ang_min
        else:
            pts_2d.append((cx, rect_ymax))
            start_ang = math.pi * 0.5
            end_ang = 2.0 * math.pi + ang_min
        segs = 56
        for i in range(segs + 1):
            a = start_ang + (end_ang - start_ang) * (i / float(segs))
            pts_2d.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    else:
        pts_2d = [(rect_xmax, rect_ymin), (rect_xmax, rect_ymax), (cx, rect_ymax)]
        segs = 56
        for i in range(segs + 1):
            a = math.pi * 0.5 + (math.pi) * (i / float(segs))
            pts_2d.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
        pts_2d.append((cx, rect_ymin))

    # Deduplicate consecutive very close vertices
    clean_2d: list[tuple[float, float]] = []
    for p in pts_2d:
        if not clean_2d or math.hypot(p[0] - clean_2d[-1][0], p[1] - clean_2d[-1][1]) > 1e-4:
            clean_2d.append(p)
    if len(clean_2d) > 2 and math.hypot(clean_2d[0][0] - clean_2d[-1][0], clean_2d[0][1] - clean_2d[-1][1]) <= 1e-4:
        clean_2d.pop()

    bm = bmesh.new()
    bot_v = [bm.verts.new((x, y, z_bottom)) for x, y in clean_2d]
    top_v = [bm.verts.new((x, y, z_top)) for x, y in clean_2d]
    n = len(clean_2d)
    bm.faces.new(list(reversed(bot_v)))
    bm.faces.new(top_v)
    for i in range(n):
        ni = (i + 1) % n
        bm.faces.new((bot_v[i], bot_v[ni], top_v[ni], top_v[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    sk.assign_mat(obj, mat)
    obj.parent = parent

    # Subtle gilded brass step-edge nosing strip wrapping the visible semicircular arc
    trim_pts = []
    for i in range(41):
        a = math.radians(100.0 + 185.0 * (i / 40.0))
        trim_pts.append((cx + math.cos(a) * (r + 0.008), cy + math.sin(a) * (r + 0.008), z_top - 0.012))
    sk.add_drape_ribbon(
        f"{name}_GoldTrim",
        trim_pts,
        widths=0.028,
        thickness=0.018,
        mat=gold_mat,
        parent=parent,
        cross_segments=3,
        length_subdiv=1,
        camber=0.0,
    )
    return obj


def _build_floor_and_dais(mats: dict[str, bpy.types.Material], root: bpy.types.Object) -> None:
    # Wide emerald choir carpet floor at z = 0.0
    sk.add_box("CarpetFloor", (44.0, 44.0, 0.04), (0.0, 1.5, -0.02), mats["carpet_floor"], parent=root)

    # Curved 3-step sanctuary dais centered at (2.65, 1.55) + flush right altar extension (x=2.65..6.8, y=0.0..5.0)
    tiers = [
        ("DaisStep1", 3.05, 0.00, 0.18, mats["step_1"], 6.80, 0.0, 5.0),
        ("DaisStep2", 2.70, 0.18, 0.36, mats["step_2"], 6.80, 0.0, 5.0),
        ("DaisStep3", 2.35, 0.36, 0.54, mats["step_3"], 6.80, 0.0, 5.0),
    ]
    for tname, rad, zb, zt, mat, xmax, ymin, ymax in tiers:
        _build_dais_tier_mesh(
            tname,
            (2.65, 1.55),
            rad,
            zb,
            zt,
            xmax,
            ymin,
            ymax,
            mat,
            mats["gold_metal"],
            root,
        )


def _build_pilaster(
    name: str,
    x: float,
    y_back: float,
    mats: dict[str, bpy.types.Material],
    parent: bpy.types.Object,
) -> None:
    """Monumental neoclassical fluted pilaster with molded base, inset marble panel, and capital."""
    width = 1.36
    # Molded base plinth
    sk.add_box(f"{name}_BaseLow", (width + 0.24, 1.05, 0.42), (x, y_back - 0.16, 0.21), mats["stone_dark"], parent=parent, bevel=0.02)
    sk.add_box(f"{name}_BaseMid", (width + 0.14, 0.94, 0.44), (x, y_back - 0.12, 0.64), mats["stone_warm"], parent=parent, bevel=0.018)
    sk.add_box(f"{name}_BaseCap", (width + 0.20, 0.98, 0.16), (x, y_back - 0.14, 0.94), mats["stone_marble"], parent=parent, bevel=0.015)

    # Main monumental shaft
    sk.add_box(f"{name}_Shaft", (width, 0.84, 6.28), (x, y_back - 0.06, 4.16), mats["stone_warm"], parent=parent, bevel=0.015)
    # Recessed dark-veined marble center panel matching David's painting
    sk.add_box(f"{name}_MarblePanel", (0.76, 0.08, 5.10), (x, y_back - 0.47, 4.18), mats["marble_panel"], parent=parent, bevel=0.01)
    sk.add_box(f"{name}_PanelBorderT", (0.88, 0.11, 0.09), (x, y_back - 0.48, 6.76), mats["stone_marble"], parent=parent)
    sk.add_box(f"{name}_PanelBorderB", (0.88, 0.11, 0.09), (x, y_back - 0.48, 1.60), mats["stone_marble"], parent=parent)

    # Fluted flanking half-rounds/ribs framing the marble panel
    for side in (-1.0, 1.0):
        for offset in (0.48, 0.59):
            fx = x + side * offset
            sk.add_cyl(f"{name}_Flute_{side:+.0f}_{offset:.2f}", 0.042, 6.10, (fx, y_back - 0.48, 4.16), mats["stone_marble"], vertices=12, parent=parent)

    # Capital with gold necking ring and stepped abacus
    sk.add_box(f"{name}_CapNeck", (width + 0.10, 0.90, 0.12), (x, y_back - 0.10, 7.36), mats["gold_metal"], parent=parent, bevel=0.01)
    sk.add_box(f"{name}_CapBell", (width + 0.22, 1.02, 0.28), (x, y_back - 0.15, 7.56), mats["stone_warm"], parent=parent, bevel=0.02)
    sk.add_box(f"{name}_CapAbacus", (width + 0.34, 1.12, 0.18), (x, y_back - 0.20, 7.78), mats["stone_marble"], parent=parent, bevel=0.018)


def _build_arch_vault(
    name: str,
    cx: float,
    y_front: float,
    z_spring: float,
    r_inner: float,
    r_outer: float,
    depth: float,
    mats: dict[str, bpy.types.Material],
    parent: bpy.types.Object,
) -> None:
    """Semicircular neoclassical arch ring with coffered soffit recesses & keystone."""
    segs = 20
    yc = y_front + depth * 0.5
    for i in range(segs):
        a0 = math.pi * (i / float(segs))
        a1 = math.pi * ((i + 1) / float(segs))
        am = 0.5 * (a0 + a1)
        rm = 0.5 * (r_inner + r_outer)
        chord = 2.0 * rm * math.sin(0.5 * (a1 - a0)) * 1.06
        rad_t = r_outer - r_inner
        vx = cx + math.cos(am) * rm
        vz = z_spring + math.sin(am) * rm
        rot_y = 90.0 - math.degrees(am)
        sk.add_box(
            f"{name}_Voussoir_{i:02d}",
            (chord, depth, rad_t),
            (vx, yc, vz),
            mats["stone_warm"] if i % 2 == 0 else mats["stone_marble"],
            rotation_deg=(0.0, rot_y, 0.0),
            parent=parent,
            bevel=0.012,
        )
        # Coffered soffit dark inset + gold rosette every segment
        rx = cx + math.cos(am) * (r_inner + 0.03)
        rz = z_spring + math.sin(am) * (r_inner + 0.03)
        sk.add_box(
            f"{name}_Coffer_{i:02d}",
            (chord * 0.72, depth * 0.62, 0.06),
            (rx, yc, rz),
            mats["stone_dark"],
            rotation_deg=(0.0, rot_y, 0.0),
            parent=parent,
        )
        sk.add_sphere(
            f"{name}_Rosette_{i:02d}",
            0.055,
            (rx, yc - 0.06, rz),
            mats["gold_metal"],
            scale=(1.0, 1.0, 0.55),
            rotation_deg=(0.0, rot_y, 0.0),
            parent=parent,
            segments=10,
            ring_count=6,
        )

    # Outer molded archivolts & keystone
    sk.add_box(f"{name}_Keystone", (0.34, depth + 0.14, r_outer - r_inner + 0.18), (cx, yc - 0.05, z_spring + 0.5 * (r_inner + r_outer) + 0.04), mats["stone_marble"], parent=parent, bevel=0.018)

    # Upper spandrel triangles filling up cleanly to entablature z=9.65
    spandrel_top = 9.65
    for side in (-1.0, 1.0):
        sx = cx + side * (r_inner + 0.55)
        sk.add_box(f"{name}_Spandrel_{side:+.0f}", (1.30, depth * 0.85, max(0.4, spandrel_top - (z_spring + r_inner * 0.55))), (sx, yc + 0.06, z_spring + r_inner * 0.55 + 0.5 * (spandrel_top - (z_spring + r_inner * 0.55))), mats["stone_dark"], parent=parent)


def _build_swagged_curtain_pair(
    name: str,
    x_left: float,
    x_right: float,
    y_plane: float,
    z_top: float,
    z_tieback: float,
    z_bottom: float,
    mats: dict[str, bpy.types.Material],
    parent: bpy.types.Object,
) -> None:
    """Build lush multi-fold emerald-green velvet swagged curtains with golden tieback cords & tassels."""
    mid_x = 0.5 * (x_left + x_right)
    half_span = 0.5 * (x_right - x_left)

    for side_tag, sgn in (("L", -1.0), ("R", 1.0)):
        edge_x = mid_x + sgn * half_span
        tie_x = edge_x - sgn * 0.20
        # 3 staggered overlapping cloth folds bowed outward along the semicircular arch opening
        for f_idx, (x_shift, y_shift, w_top, w_mid, w_bot, mat_key) in enumerate((
            (0.00, 0.00, 0.62, 0.44, 0.52, "velvet_green"),
            (0.20, -0.09, 0.50, 0.36, 0.44, "velvet_green_dark"),
            (0.36, -0.04, 0.40, 0.32, 0.36, "velvet_green"),
        )):
            spine = [
                (mid_x + sgn * (0.28 + x_shift * 0.85), y_plane + y_shift, z_top),
                (mid_x + sgn * (half_span * 0.68 + x_shift * 0.35), y_plane + y_shift - 0.14, z_top - (z_top - z_tieback) * 0.28),
                (mid_x + sgn * (half_span * 0.90 + x_shift * 0.12), y_plane + y_shift - 0.18, z_top - (z_top - z_tieback) * 0.64),
                (tie_x + sgn * (f_idx - 1) * 0.04, y_plane + y_shift - 0.10, z_tieback),
                (edge_x - sgn * (0.14 - f_idx * 0.03), y_plane + y_shift - 0.06, 0.5 * (z_tieback + z_bottom)),
                (edge_x - sgn * (0.10 - f_idx * 0.04), y_plane + y_shift + 0.02, z_bottom),
            ]
            sk.add_drape_ribbon(
                f"{name}_{side_tag}_Fold{f_idx}",
                spine,
                widths=(w_top, w_top * 0.88, w_mid * 1.15, w_mid * 0.72, w_bot, w_bot * 1.08),
                thickness=0.055,
                mat=mats[mat_key],
                parent=parent,
                cross_segments=7,
                length_subdiv=3,
                camber=0.08,
                normal_hint=(0.0, -1.0, 0.0),
            )

        # Golden braided tieback cord hugging the pinched waist + hanging bell tassel
        tie_spine = [
            (edge_x + sgn * 0.06, y_plane + 0.08, z_tieback + 0.16),
            (tie_x - sgn * 0.18, y_plane - 0.34, z_tieback - 0.02),
            (edge_x + sgn * 0.04, y_plane - 0.18, z_tieback + 0.06),
        ]
        sk.add_drape_ribbon(
            f"{name}_{side_tag}_TieCord",
            tie_spine,
            widths=0.052,
            thickness=0.042,
            mat=mats["gold_metal"],
            parent=parent,
            cross_segments=3,
            length_subdiv=3,
            camber=0.0,
            normal_hint=(0.0, -1.0, 0.0),
        )
        tx = tie_x - sgn * 0.18
        sk.add_cyl(f"{name}_{side_tag}_TasselCord", 0.018, 0.32, (tx, y_plane - 0.32, z_tieback - 0.18), mats["gold_metal"], vertices=10, parent=parent)
        sk.add_cone(f"{name}_{side_tag}_TasselBell", 0.072, 0.028, 0.24, (tx, y_plane - 0.32, z_tieback - 0.42), mats["gold_metal"], vertices=14, parent=parent)

    # Top gathered arch valance swag crowning the opening
    val_spine = [
        (x_left + 0.10, y_plane - 0.16, z_top - 0.12),
        (mid_x - half_span * 0.35, y_plane - 0.28, z_top - 0.62),
        (mid_x, y_plane - 0.30, z_top - 0.78),
        (mid_x + half_span * 0.35, y_plane - 0.28, z_top - 0.62),
        (x_right - 0.10, y_plane - 0.16, z_top - 0.12),
    ]
    sk.add_drape_ribbon(
        f"{name}_TopValance",
        val_spine,
        widths=(0.38, 0.56, 0.64, 0.56, 0.38),
        thickness=0.06,
        mat=mats["velvet_green_dark"],
        parent=parent,
        cross_segments=5,
        length_subdiv=3,
        camber=0.10,
        normal_hint=(0.0, -1.0, 0.0),
    )


def _build_papal_tapestry_bay(mats: dict[str, bpy.types.Material], root: bpy.types.Object) -> None:
    """Far-left crimson-and-cream papal tapestry canopy bay with golden stars, crossed keys & baldachin."""
    x_c = -7.35
    y_t = 7.40
    # Cream tapestry inner field
    sk.add_box("PapalTapestry_Field", (1.88, 0.10, 7.30), (x_c, y_t + 0.10, 3.85), mats["cream_tapestry"], parent=root)
    # Flanking deep crimson velvet banners
    for tag, bx in (("L", -8.46), ("R", -6.24)):
        sk.add_box(f"PapalTapestry_Banner_{tag}", (0.42, 0.18, 7.50), (bx, y_t, 3.90), mats["velvet_crimson"], parent=root, bevel=0.015)
        sk.add_box(f"PapalTapestry_GoldTrim_{tag}", (0.045, 0.21, 7.45), (bx + (0.19 if tag == "L" else -0.19), y_t - 0.02, 3.90), mats["gold_metal"], parent=root)

    # Tiny golden stars grid batched into a single clean bmesh
    bm = bmesh.new()
    for row in range(11):
        sz = 1.05 + row * 0.52
        cols = 6 if row % 2 == 0 else 5
        for col in range(cols):
            sx = x_c - 0.72 + (col + (0.5 if row % 2 else 0.0)) * 0.285
            if abs(sx - x_c) < 0.28 and (abs(sz - 6.0) < 0.65 or abs(sz - 2.65) < 0.55):
                continue
            ret = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=4, radius1=0.036, radius2=0.036, depth=0.022)
            for v in ret["verts"]:
                # Rotate to face -Y
                vx, vy, vz = v.co.x, v.co.y, v.co.z
                v.co.x = sx + vx
                v.co.y = y_t + 0.035 + vz
                v.co.z = sz + vy
    mesh = bpy.data.meshes.new("PapalTapestry_Stars")
    bm.to_mesh(mesh)
    bm.free()
    stars_obj = bpy.data.objects.new("PapalTapestry_Stars", mesh)
    bpy.context.collection.objects.link(stars_obj)
    sk.assign_mat(stars_obj, mats["gold_metal"])
    stars_obj.parent = root

    # Upper crossed papal keys + tiara emblem
    for sgn in (-1.0, 1.0):
        sk.add_cyl(f"PapalKey_Shaft_{sgn:+.0f}", 0.032, 1.18, (x_c, y_t + 0.01, 6.02), mats["gold_metal"], rotation_deg=(0.0, sgn * 38.0, 0.0), vertices=10, parent=root)
        sk.add_torus(f"PapalKey_Bow_{sgn:+.0f}", 0.11, 0.024, (x_c + sgn * 0.34, y_t - 0.01, 5.58), mats["gold_metal"], rotation_deg=(90.0, 0.0, 0.0), parent=root, major_segments=16, minor_segments=6)
        sk.add_box(f"PapalKey_Bit_{sgn:+.0f}", (0.16, 0.04, 0.14), (x_c - sgn * 0.28, y_t - 0.01, 6.46), mats["gold_metal"], rotation_deg=(0.0, sgn * 38.0, 0.0), parent=root)
    sk.add_cone("PapalTiara", 0.18, 0.05, 0.36, (x_c, y_t - 0.02, 6.06), mats["crown_gold"], vertices=16, parent=root)

    # Lower arched gold roundel cross motif
    sk.add_torus("PapalMedallion_Ring", 0.36, 0.032, (x_c, y_t + 0.01, 2.65), mats["gold_metal"], rotation_deg=(90.0, 0.0, 0.0), parent=root, major_segments=26, minor_segments=8)
    sk.add_box("PapalMedallion_CrossV", (0.065, 0.04, 0.48), (x_c, y_t + 0.01, 2.65), mats["gold_metal"], parent=root)
    sk.add_box("PapalMedallion_CrossH", (0.36, 0.04, 0.065), (x_c, y_t + 0.01, 2.72), mats["gold_metal"], parent=root)

    # Ornate scalloped fringed valance & curved crimson dome canopy
    sk.add_box("PapalCanopy_Valance", (2.68, 0.46, 0.44), (x_c, y_t - 0.22, 7.66), mats["velvet_crimson_dark"], parent=root, bevel=0.03)
    for i in range(9):
        fx = x_c - 1.12 + i * 0.28
        sk.add_cone(f"PapalCanopy_Scallop_{i}", 0.14, 0.02, 0.24, (fx, y_t - 0.42, 7.36), mats["gold_metal"], vertices=10, parent=root)
    # Flatter ribbed baroque baldachin cupola rising gently under the wooden overhang
    sk.add_cone("PapalCanopy_Dome", 1.32, 0.72, 0.92, (x_c, y_t - 0.14, 8.34), mats["velvet_crimson_dark"], vertices=16, parent=root)
    for i in range(7):
        rx = x_c - 0.90 + i * 0.30
        sk.add_box(f"PapalCanopy_Rib_{i}", (0.04, 0.12, 0.94), (rx, y_t - 0.48, 8.32), mats["gold_metal"], rotation_deg=(18.0, 0.0, 0.0), parent=root)

    # Heavy projecting dark-wood baldachin overhang (kept high at z=8.85..9.55, clear of all cameras)
    sk.add_box("Baldachin_Overhang", (3.75, 1.95, 0.58), (-6.05, 6.55, 9.14), mats["dark_wood"], parent=root, bevel=0.04)
    sk.add_box("Baldachin_GoldTrim", (3.82, 2.02, 0.08), (-6.05, 6.55, 8.84), mats["gold_metal"], parent=root)


def _build_right_wall_relief(mats: dict[str, bpy.types.Material], root: bpy.types.Object) -> None:
    """Right-wall classical sculpted marble relief group (x=7.2, y=3.2, z=4.8..8.2)."""
    rel = sk.new_root("RightWallRelief", (7.22, 3.20, 4.80), parent=root)
    # Framed recessed architectural plaque
    sk.add_box("Relief_Frame", (0.28, 2.50, 3.45), (0.14, 0.0, 1.72), mats["stone_dark"], parent=rel, bevel=0.02)
    sk.add_box("Relief_Backing", (0.16, 2.18, 3.12), (0.04, 0.0, 1.72), mats["stone_warm"], parent=rel)
    # Draped neoclassical sculptural base cloud/plinth
    sk.add_sphere("Relief_CloudL", 0.58, (-0.10, -0.45, 0.58), mats["stone_marble"], scale=(0.48, 1.25, 0.68), parent=rel)
    sk.add_sphere("Relief_CloudR", 0.64, (-0.12, 0.42, 0.72), mats["stone_marble"], scale=(0.52, 1.32, 0.80), parent=rel)
    # Reclining allegorical main figure torso, shoulder, head & sweeping draped legs
    sk.add_sphere("Relief_FigureTorso", 0.36, (-0.18, 0.08, 1.56), mats["stone_marble"], scale=(0.68, 1.05, 1.48), rotation_deg=(28.0, 0.0, 0.0), parent=rel)
    sk.add_sphere("Relief_FigureHead", 0.19, (-0.20, 0.38, 2.18), mats["stone_marble"], scale=(0.82, 0.90, 1.12), parent=rel)
    sk.add_limb("Relief_FigureArm", (-0.22, 0.28, 1.88), (-0.24, -0.48, 2.26), 0.10, 0.075, mats["stone_marble"], parent=rel)
    sk.add_limb("Relief_FigureLeg", (-0.20, -0.10, 1.18), (-0.18, -0.78, 0.72), 0.15, 0.10, mats["stone_marble"], parent=rel)
    # Winged putto relief beside lower front edge
    sk.add_sphere("Relief_PuttoBody", 0.21, (-0.18, -0.76, 1.24), mats["stone_marble"], scale=(0.75, 0.92, 1.22), parent=rel)
    sk.add_sphere("Relief_PuttoHead", 0.13, (-0.20, -0.74, 1.56), mats["stone_marble"], parent=rel)
    # Sweeping marble drapery folds
    sk.add_drape_ribbon(
        "Relief_Drape",
        [(-0.22, 0.62, 2.85), (-0.24, 0.22, 2.02), (-0.24, -0.26, 1.38), (-0.18, -0.78, 0.56)],
        widths=(0.38, 0.54, 0.62, 0.48),
        thickness=0.09,
        mat=mats["stone_marble"],
        parent=rel,
        cross_segments=5,
        length_subdiv=2,
        camber=0.08,
        normal_hint=(-1.0, 0.0, 0.0),
    )


def _build_high_altar(mats: dict[str, bpy.types.Material], root: bpy.types.Object) -> None:
    """Baroque gilded bronze High Altar strictly inside x=3.45..5.45, y=1.6..2.6, resting on z=0.54."""
    altar = sk.new_root("HighAltar", (4.45, 2.10, 0.54), parent=root)

    # Altar mensa / table base (width 1.96, depth 0.92 -> x=3.47..5.43, y=1.64..2.56)
    sk.add_box("Altar_BasePlinth", (1.96, 0.94, 0.14), (0.0, 0.0, 0.07), mats["stone_marble"], parent=altar, bevel=0.015)
    sk.add_box("Altar_Body", (1.84, 0.84, 0.86), (0.0, 0.0, 0.57), mats["velvet_crimson_dark"], parent=altar, bevel=0.012)
    sk.add_box("Altar_FrontalGold", (1.56, 0.04, 0.66), (0.0, -0.43, 0.56), mats["bronze_altar"], parent=altar, bevel=0.008)
    sk.add_box("Altar_FrontalInner", (1.36, 0.05, 0.48), (0.0, -0.435, 0.56), mats["stone_marble"], parent=altar)
    sk.add_torus("Altar_FrontalCrest", 0.16, 0.024, (0.0, -0.46, 0.56), mats["gold_metal"], rotation_deg=(90.0, 0.0, 0.0), parent=altar, major_segments=20, minor_segments=8)

    # Corner gilded pilasters & mensa slab with ivory altar cloth drape
    for sx in (-0.86, 0.86):
        sk.add_box(f"Altar_Pilaster_{sx:+.2f}", (0.16, 0.88, 0.88), (sx, 0.0, 0.58), mats["bronze_altar"], parent=altar, bevel=0.012)
    sk.add_box("Altar_Mensa", (2.00, 0.96, 0.12), (0.0, 0.0, 1.06), mats["ivory_silk"], parent=altar, bevel=0.018)
    sk.add_box("Altar_MensaRim", (2.02, 0.98, 0.032), (0.0, 0.0, 1.02), mats["gold_metal"], parent=altar)

    # Stepped ornate baroque retable & central domed tabernacle
    sk.add_box("Altar_Gradine1", (1.92, 0.56, 0.28), (0.0, 0.16, 1.26), mats["bronze_altar"], parent=altar, bevel=0.015)
    sk.add_box("Altar_Gradine2", (1.84, 0.42, 0.34), (0.0, 0.22, 1.56), mats["gold_metal"], parent=altar, bevel=0.015)
    sk.add_cyl("Altar_TabernacleBody", 0.24, 0.56, (0.0, 0.14, 1.66), mats["bronze_altar"], vertices=18, parent=altar)
    sk.add_sphere("Altar_TabernacleDome", 0.24, (0.0, 0.14, 1.98), mats["gold_metal"], scale=(1.0, 1.0, 0.82), parent=altar, segments=18, ring_count=10)
    sk.add_sphere("Altar_TabernacleFinial", 0.045, (0.0, 0.14, 2.22), mats["crown_gold"], parent=altar, segments=10, ring_count=6)

    # 7 towering slender white wax candles rising to z = 6.0..6.4m (world Z = 0.54 + local_z)
    candle_specs = [
        (-0.82, 0.14, 1.88, 6.00),
        (-0.55, 0.16, 2.02, 6.14),
        (-0.28, 0.18, 2.16, 6.28),
        (0.00, 0.28, 2.28, 6.40),
        (0.28, 0.18, 2.16, 6.28),
        (0.55, 0.16, 2.02, 6.14),
        (0.82, 0.14, 1.88, 6.00),
    ]
    for idx, (lx, ly, sock_top_local, world_flame_z) in enumerate(candle_specs, start=1):
        # Ornate stepped bronze candelabrum stem & drip pan
        stem_h = sock_top_local - 1.32
        sk.add_cyl(f"AltarCandle_{idx}_Base", 0.095, 0.16, (lx, ly, 1.40), mats["bronze_altar"], vertices=14, parent=altar)
        sk.add_cone(f"AltarCandle_{idx}_Stem", 0.068, 0.032, stem_h, (lx, ly, 1.32 + stem_h * 0.5), mats["bronze_altar"], vertices=14, parent=altar)
        sk.add_sphere(f"AltarCandle_{idx}_Knop", 0.056, (lx, ly, 1.32 + stem_h * 0.56), mats["gold_metal"], scale=(1.1, 1.1, 0.72), parent=altar, segments=12, ring_count=8)
        sk.add_cyl(f"AltarCandle_{idx}_Pan", 0.088, 0.032, (lx, ly, sock_top_local), mats["gold_metal"], vertices=16, parent=altar)

        # Towering slender wax taper
        wax_top_local = world_flame_z - 0.54 - 0.10
        wax_h = max(0.5, wax_top_local - sock_top_local)
        sk.add_cyl(
            f"AltarCandle_{idx}_Wax",
            0.030,
            wax_h,
            (lx, ly, sock_top_local + wax_h * 0.5),
            mats["wax_white"],
            vertices=14,
            parent=altar,
        )
        # Glowing amber teardrop flame
        sk.add_cone(
            f"AltarCandle_{idx}_Flame",
            0.026,
            0.002,
            0.135,
            (lx, ly, wax_top_local + 0.072),
            mats["flame_amber"],
            vertices=10,
            parent=altar,
        )
        sk.add_sphere(
            f"AltarCandle_{idx}_FlameBase",
            0.024,
            (lx, ly, wax_top_local + 0.020),
            mats["flame_amber"],
            scale=(1.0, 1.0, 0.9),
            parent=altar,
            segments=10,
            ring_count=6,
        )

    # Tall gilded altar crucifix positioned cleanly ahead of the center candle (local y = -0.14)
    c_y = -0.14
    sk.add_box("AltarCrucifix_Base", (0.28, 0.24, 0.16), (0.0, c_y, 1.20), mats["bronze_altar"], parent=altar, bevel=0.015)
    sk.add_cyl("AltarCrucifix_Shaft", 0.028, 3.82, (0.0, c_y, 3.19), mats["crown_gold"], vertices=12, parent=altar)
    sk.add_box("AltarCrucifix_Beam", (0.64, 0.045, 0.068), (0.0, c_y, 4.66), mats["crown_gold"], parent=altar, bevel=0.008)
    sk.add_box("AltarCrucifix_HeadCap", (0.07, 0.05, 0.28), (0.0, c_y, 5.02), mats["crown_gold"], parent=altar, bevel=0.008)
    # Subtle sculpted corpus silhouette
    sk.add_sphere("AltarCrucifix_Corpus", 0.065, (0.0, c_y - 0.032, 4.52), mats["gold_metal"], scale=(0.82, 0.65, 2.35), parent=altar, segments=12, ring_count=8)
    sk.add_limb("AltarCrucifix_ArmL", (-0.02, c_y - 0.03, 4.62), (-0.24, c_y - 0.03, 4.68), 0.022, 0.016, mats["gold_metal"], parent=altar)
    sk.add_limb("AltarCrucifix_ArmR", (0.02, c_y - 0.03, 4.62), (0.24, c_y - 0.03, 4.68), 0.022, 0.016, mats["gold_metal"], parent=altar)


def _build_lattice_window(
    name: str,
    cx: float,
    y: float,
    z_bot: float,
    z_top: float,
    width: float,
    mats: dict[str, bpy.types.Material],
    parent: bpy.types.Object,
) -> None:
    """Softly glowing arched cathedral diamond-lattice window behind upper spectator gallery."""
    h = z_top - z_bot
    sk.add_box(f"{name}_Glass", (width, 0.06, h), (cx, y, 0.5 * (z_bot + z_top)), mats["window_glow"], parent=parent)
    # Vertical mullions
    for i in range(5):
        mx = cx - width * 0.40 + i * (width * 0.20)
        sk.add_box(f"{name}_Mullion_{i}", (0.048, 0.10, h), (mx, y - 0.04, 0.5 * (z_bot + z_top)), mats["stone_dark"], parent=parent)
    # Horizontal transoms & subtle diagonal diamond lattice bars
    for j in range(6):
        mz = z_bot + 0.35 + j * ((h - 0.55) / 5.0)
        sk.add_box(f"{name}_Transom_{j}", (width, 0.09, 0.038), (cx, y - 0.04, mz), mats["stone_dark"], parent=parent)
    for k in range(-4, 5):
        lx = cx + k * 0.36
        for rot in (34.0, -34.0):
            sk.add_box(
                f"{name}_Lattice_{k}_{rot:+.0f}",
                (0.020, 0.08, h * 0.92),
                (max(cx - width * 0.46, min(cx + width * 0.46, lx)), y - 0.035, 0.5 * (z_bot + z_top)),
                mats["stone_dark"],
                rotation_deg=(0.0, rot, 0.0),
                parent=parent,
            )


def _build_balconies_and_spectators(mats: dict[str, bpy.types.Material], root: bpy.types.Object) -> int:
    """Build the 3 elevated balconies packed with exactly 42 static spectators matching the painting."""
    count = 0

    # --- 1) Center Royal Tribune (z=3.10, y=7.4..8.0, x=-1.02..+1.92) ---
    trib_xc = 0.45
    # Emerald velvet draped parapet hanging continuously behind the Archbishop & bishops (down to z=0.90)
    sk.add_box("RoyalTribune_Floor", (3.08, 1.75, 0.16), (trib_xc, 8.15, 3.02), mats["dark_wood"], parent=root)
    sk.add_box("RoyalTribune_Parapet", (3.02, 0.18, 2.96), (trib_xc, 7.16, 2.38), mats["velvet_green"], parent=root, bevel=0.02)
    sk.add_box("RoyalTribune_ParapetShade", (2.96, 0.06, 0.22), (trib_xc, 7.08, 3.74), mats["velvet_green_dark"], parent=root)
    sk.add_box("RoyalTribune_ParapetHem", (3.04, 0.20, 0.075), (trib_xc, 7.16, 0.90), mats["gold_metal"], parent=root, bevel=0.012)
    sk.add_box("RoyalTribune_Rail", (3.08, 0.22, 0.085), (trib_xc, 7.16, 3.88), mats["gold_metal"], parent=root, bevel=0.015)
    # Warm stone recessed alcove wall closing voids beneath Royal Tribune & behind standing officers
    sk.add_box("CenterAlcove_BackWall", (3.40, 0.28, 5.10), (trib_xc, 8.92, 2.55), mats["stone_warm"], parent=root)
    sk.add_box("CenterAlcove_MarblePanel", (2.35, 0.08, 1.80), (trib_xc, 8.76, 4.18), mats["marble_panel"], parent=root, bevel=0.012)
    sk.add_box("CenterAlcove_DadoTrim", (3.10, 0.12, 0.10), (trib_xc, 8.76, 3.22), mats["stone_marble"], parent=root)
    sk.add_box("CenterAlcove_LowerPanel", (2.35, 0.08, 2.15), (trib_xc, 8.76, 1.48), mats["marble_panel"], parent=root, bevel=0.012)

    # 3 seated royal ladies (Madame Mère centered at x=0.45 in luminous ivory_silk & diadem)
    tribune_seated = [
        ("Tribune_Lady_L", (-0.42, 7.72, 3.10), 172.0, "pastel_rose", "hair_dark", "diadem", "velvet_crimson"),
        ("Tribune_MadameMere", (0.45, 7.68, 3.10), 180.0, "ivory_silk", "hair_silver", "diadem", "velvet_crimson"),
        ("Tribune_Lady_R", (1.32, 7.72, 3.10), 188.0, "pastel_champagne", "hair_brown", "diadem", "velvet_crimson"),
    ]
    for name, loc, yaw, robe_k, hair_k, hat_k, chair_k in tribune_seated:
        sk.add_seated_figure(
            name,
            loc,
            yaw,
            mats,
            mats[robe_k],
            height=1.66,
            chair_mat=mats[chair_k],
            hair_mat=mats[hair_k],
            hat_kind=hat_k,
            arm_pose="lap",
        )
        count += 1

    # 3 standing officers / chamberlains directly behind them
    tribune_standing = [
        ("Tribune_Chamberlain_L", (-0.68, 8.16, 3.10), 176.0, "velvet_navy", None, "gold_metal", "hair_silver"),
        ("Tribune_Officer_C", (-0.06, 8.20, 3.10), 180.0, "velvet_royal_blue", "velvet_crimson", None, "hair_dark"),
        ("Tribune_Officer_R", (0.98, 8.16, 3.10), 184.0, "velvet_crimson", "velvet_crimson_dark", "velvet_royal_blue", "hair_brown"),
    ]
    for name, loc, yaw, robe_k, cloak_k, sash_k, hair_k in tribune_standing:
        sk.add_figure(
            name,
            loc,
            yaw,
            mats,
            mats[robe_k],
            height=1.74,
            style="male_court",
            cloak_mat=mats[cloak_k] if cloak_k else None,
            sash_mat=mats[sash_k] if sash_k else None,
            hair_mat=mats[hair_k],
            arm_pose="rest",
        )
        count += 1

    # --- 2) Center Upper Spectator Gallery (deck raised to z=5.22 so standing Tribune officers show full heads!) ---
    sk.add_box("UpperGallery_Deck", (3.08, 1.80, 0.14), (trib_xc, 8.55, 5.15), mats["dark_wood"], parent=root)
    sk.add_box("UpperGallery_Riser", (3.04, 0.90, 0.56), (trib_xc, 8.95, 5.48), mats["stone_dark"], parent=root)
    sk.add_box("UpperGallery_Parapet", (3.00, 0.16, 0.72), (trib_xc, 7.64, 5.46), mats["velvet_green_dark"], parent=root, bevel=0.015)
    sk.add_box("UpperGallery_Rail", (3.06, 0.20, 0.08), (trib_xc, 7.64, 5.85), mats["gold_metal"], parent=root, bevel=0.015)

    # Softly glowing arched cathedral lattice window behind Center Upper Gallery
    _build_lattice_window("CenterGalleryWindow", trib_xc, 9.48, 5.75, 9.15, 2.75, mats, root)

    upper_palette = [
        ("velvet_navy", "hair_dark", None),
        ("pastel_rose", "hair_brown", "bonnet"),
        ("velvet_black", "hair_silver", None),
        ("pastel_blue", "hair_dark", "diadem"),
        ("velvet_crimson_dark", "hair_brown", None),
        ("ivory_silk", "hair_dark", "bonnet"),
        ("velvet_royal_blue", "hair_silver", None),
        ("pastel_champagne", "hair_brown", "diadem"),
    ]
    # Row 1: 10 spectators leaning at the balustrade (z=5.18, y=8.16 clear behind parapet!)
    for i in range(10):
        px = -0.82 + i * 0.282
        robe_k, hair_k, hat_k = upper_palette[i % len(upper_palette)]
        sk.add_seated_figure(
            f"UpperGallery_R1_{i+1:02d}",
            (px, 8.16 + (i % 2) * 0.06, 5.18),
            180.0 + ((i % 3) - 1) * 8.0,
            mats,
            mats[robe_k],
            height=1.56 + (i % 3) * 0.04,
            hair_mat=mats[hair_k],
            hat_kind=hat_k,
            arm_pose="leaning",
        )
        count += 1
    # Row 2: 10 staggered spectators raised on the back tier
    for i in range(10):
        px = -0.74 + i * 0.278
        robe_k, hair_k, hat_k = upper_palette[(i + 3) % len(upper_palette)]
        sk.add_seated_figure(
            f"UpperGallery_R2_{i+1:02d}",
            (px, 8.68 + (i % 2) * 0.05, 5.76),
            180.0 + (((i + 1) % 3) - 1) * 9.0,
            mats,
            mats[robe_k],
            height=1.60 + (i % 3) * 0.04,
            hair_mat=mats[hair_k],
            hat_kind=hat_k,
            arm_pose="leaning",
        )
        count += 1

    # --- 3) Right Archway Spectator Gallery (z=4.3..4.9, y=8.0..8.8) -> 16 spectators ---
    r_xc = 4.60
    sk.add_box("RightGallery_Deck", (2.72, 1.80, 0.16), (r_xc, 8.45, 4.22), mats["dark_wood"], parent=root)
    sk.add_box("RightGallery_Riser", (2.68, 0.90, 0.62), (r_xc, 8.85, 4.56), mats["stone_dark"], parent=root)
    sk.add_box("RightGallery_Parapet", (2.64, 0.16, 2.27), (r_xc, 7.56, 3.985), mats["velvet_green_dark"], parent=root, bevel=0.015)
    sk.add_box("RightGallery_ParapetHem", (2.68, 0.19, 0.07), (r_xc, 7.56, 2.85), mats["gold_metal"], parent=root, bevel=0.012)
    sk.add_box("RightGallery_Rail", (2.70, 0.20, 0.08), (r_xc, 7.56, 5.14), mats["gold_metal"], parent=root, bevel=0.015)
    # Warm stone recessed alcove wall beneath Right Gallery so no dark void peeks past High Altar
    sk.add_box("RightAlcove_BackWall", (3.10, 0.28, 4.16), (r_xc, 8.92, 2.08), mats["stone_warm"], parent=root)
    sk.add_box("RightAlcove_MarblePanel", (2.05, 0.08, 2.40), (r_xc, 8.76, 1.80), mats["marble_panel"], parent=root, bevel=0.012)
    # Soft arched window backdrop behind right gallery
    _build_lattice_window("RightGalleryWindow", r_xc, 9.48, 4.95, 8.85, 2.35, mats, root)

    # Row 1: 8 spectators (y=8.12..8.18 cleanly behind parapet y=7.56!)
    for i in range(8):
        px = 3.55 + i * 0.300
        robe_k, hair_k, hat_k = upper_palette[(i + 1) % len(upper_palette)]
        sk.add_seated_figure(
            f"RightGallery_R1_{i+1:02d}",
            (px, 8.12 + (i % 2) * 0.06, 4.36),
            184.0 + ((i % 3) - 1) * 8.0,
            mats,
            mats[robe_k],
            height=1.56 + (i % 3) * 0.04,
            hair_mat=mats[hair_k],
            hat_kind=hat_k,
            arm_pose="leaning",
        )
        count += 1
    # Row 2: 8 staggered spectators
    for i in range(8):
        px = 3.63 + i * 0.295
        robe_k, hair_k, hat_k = upper_palette[(i + 5) % len(upper_palette)]
        sk.add_seated_figure(
            f"RightGallery_R2_{i+1:02d}",
            (px, 8.66 + (i % 2) * 0.05, 4.96),
            184.0 + (((i + 1) % 3) - 1) * 8.0,
            mats,
            mats[robe_k],
            height=1.60 + (i % 3) * 0.04,
            hair_mat=mats[hair_k],
            hat_kind=hat_k,
            arm_pose="leaning",
        )
        count += 1

    return count


def _build_left_wall_paneling(mats: dict[str, bpy.types.Material], root: bpy.types.Object) -> None:
    """Neoclassical warm stone wainscoting, pilasters, and inset marble bays along Wall_Left (x~-9.4)."""
    sk.add_box("WallLeft_DadoPlinth", (0.28, 12.6, 1.15), (-9.40, 2.2, 0.575), mats["stone_warm"], parent=root, bevel=0.015)
    sk.add_box("WallLeft_DadoCap", (0.36, 12.6, 0.14), (-9.36, 2.2, 1.22), mats["stone_marble"], parent=root, bevel=0.015)
    sk.add_box("WallLeft_UpperFrieze", (0.34, 12.6, 0.65), (-9.37, 2.2, 9.25), mats["stone_warm"], parent=root, bevel=0.015)
    sk.add_box("WallLeft_Cornice", (0.48, 12.6, 0.22), (-9.30, 2.2, 9.68), mats["stone_marble"], parent=root, bevel=0.02)

    pilaster_ys = (-2.6, 0.6, 3.8, 7.0)
    for idx, py in enumerate(pilaster_ys, start=1):
        sk.add_box(f"WallLeft_Pilaster_{idx}", (0.32, 0.72, 7.65), (-9.34, py, 5.12), mats["stone_warm"], parent=root, bevel=0.015)
        sk.add_box(f"WallLeft_PilasterCap_{idx}", (0.42, 0.88, 0.26), (-9.29, py, 8.84), mats["stone_marble"], parent=root, bevel=0.015)
        sk.add_box(f"WallLeft_PilasterBand_{idx}", (0.40, 0.80, 0.08), (-9.30, py, 8.66), mats["gold_metal"], parent=root)

    for idx in range(len(pilaster_ys) - 1):
        yc = 0.5 * (pilaster_ys[idx] + pilaster_ys[idx + 1])
        sk.add_box(f"WallLeft_Bay_{idx+1}", (0.14, 2.48, 7.65), (-9.46, yc, 5.12), mats["stone_warm"], parent=root)
        sk.add_box(f"WallLeft_BayPanel_{idx+1}", (0.16, 1.72, 5.65), (-9.42, yc, 5.18), mats["marble_panel"], parent=root, bevel=0.012)
        sk.add_box(f"WallLeft_BayTrimT_{idx+1}", (0.20, 1.88, 0.10), (-9.40, yc, 8.05), mats["stone_marble"], parent=root)
        sk.add_box(f"WallLeft_BayTrimB_{idx+1}", (0.20, 1.88, 0.10), (-9.40, yc, 2.30), mats["stone_marble"], parent=root)


def build_architecture(mats: dict[str, bpy.types.Material]) -> int:
    """Build complete Notre-Dame coronation architecture, High Altar, drapes & 42 gallery spectators."""
    root = sk.new_root("NotreDameArchitecture", (0.0, 0.0, 0.0))

    # 1) Ground carpet & 3-step curved sanctuary dais
    _build_floor_and_dais(mats, root)

    # 2) Enclosing outer stone walls & vaulted ceiling (far outside camera corridors)
    sk.add_box("Wall_Left", (0.6, 22.0, 12.2), (-9.8, 0.0, 6.1), mats["stone_dark"], parent=root)
    _build_left_wall_paneling(mats, root)
    sk.add_box("Wall_Right", (0.6, 22.0, 12.2), (7.65, 0.0, 6.1), mats["stone_dark"], parent=root)
    sk.add_box("Wall_FrontBehindCam", (22.0, 0.6, 12.2), (-1.0, -10.8, 6.1), mats["stone_dark"], parent=root)
    sk.add_box("Wall_BackEnclosure", (22.0, 0.6, 12.2), (-1.0, 9.95, 6.1), mats["stone_dark"], parent=root)
    sk.add_box("CeilingVault", (22.0, 22.0, 0.6), (-1.0, 0.0, 11.4), mats["stone_dark"], parent=root)

    # 3) 4 Monumental fluted neoclassical pilasters (x = -5.6, -1.7, +2.6, +6.6, y = 7.8)
    for idx, px in enumerate((-5.6, -1.7, 2.6, 6.6), start=1):
        _build_pilaster(f"Pilaster_{idx}", px, 7.80, mats, root)

    # Left-center blind bay between pilaster 1 (-5.6) and pilaster 2 (-1.7)
    sk.add_box("LeftBay_BackWall", (2.80, 0.45, 9.65), (-3.65, 8.15, 4.82), mats["stone_warm"], parent=root)
    sk.add_box("LeftBay_MarbleInset", (1.85, 0.12, 6.20), (-3.65, 7.90, 4.35), mats["marble_panel"], parent=root, bevel=0.015)

    # Semicircular arch vaults & coffered soffits over Center & Right archways
    _build_arch_vault("CenterArchVault", 0.45, 7.20, 7.70, 1.47, 1.98, 1.25, mats, root)
    _build_arch_vault("RightArchVault", 4.60, 7.20, 7.70, 1.32, 1.82, 1.25, mats, root)

    # Top monumental entablature cornice spanning full choir width
    sk.add_box("Entablature_Architrave", (19.6, 1.30, 0.28), (-1.0, 7.55, 9.68), mats["stone_warm"], parent=root, bevel=0.02)
    sk.add_box("Entablature_Frieze", (19.6, 1.20, 0.36), (-1.0, 7.60, 9.98), mats["stone_dark"], parent=root)
    sk.add_box("Entablature_Cornice", (19.8, 1.56, 0.34), (-1.0, 7.42, 10.32), mats["stone_marble"], parent=root, bevel=0.03)
    for i in range(36):
        dx = -9.2 + i * 0.48
        sk.add_box(f"Entablature_Dentil_{i:02d}", (0.16, 0.18, 0.14), (dx, 6.72, 10.12), mats["stone_warm"], parent=root)

    # 4) Far-left crimson-and-cream papal tapestry canopy bay & baldachin overhang
    _build_papal_tapestry_bay(mats, root)

    # 5) Right-wall classical sculptural marble relief
    _build_right_wall_relief(mats, root)

    # 6) Sculpted multi-fold swagged emerald velvet curtains in Center and Right archways
    _build_swagged_curtain_pair("CenterCurtain", -1.04, 1.94, 7.44, 9.02, 5.20, 3.05, mats, root)
    _build_swagged_curtain_pair("RightCurtain", 3.26, 5.94, 7.44, 8.95, 5.05, 2.85, mats, root)

    # 7) Baroque gilded bronze High Altar & 7 tall glowing candles
    _build_high_altar(mats, root)

    # 8) Elevated balconies packed with 42 static spectators
    spectator_count = _build_balconies_and_spectators(mats, root)
    return spectator_count
