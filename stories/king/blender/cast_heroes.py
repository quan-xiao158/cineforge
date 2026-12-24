"""Hero figures, royal train, papal throne, and sanctuary clergy for Coronation previs.

Exposes `build_heroes_and_clergy(mats) -> int` returning the exact hero/clergy figure count (28).
All figures are completely static (bullet-time), rooted cleanly on the emerald floor or
curved 3-step sanctuary dais centered at (2.65, 1.55), and strictly honor the High Altar
footprint and reserved camera corridors.
"""

from __future__ import annotations

import math
from typing import Sequence

import mathutils

import scene_kit as sk


def _pchip_eval(ts: Sequence[float], vs: Sequence[float], t: float) -> float:
    """Monotone piecewise cubic Hermite interpolation (smooth, zero overshoot)."""
    n = len(ts)
    if t <= ts[0]:
        return float(vs[0])
    if t >= ts[-1]:
        return float(vs[-1])
    h = [ts[i + 1] - ts[i] for i in range(n - 1)]
    delta = [(vs[i + 1] - vs[i]) / h[i] for i in range(n - 1)]
    m = [0.0] * n
    for i in range(1, n - 1):
        if delta[i - 1] * delta[i] > 0.0:
            w1 = 2.0 * h[i] + h[i - 1]
            w2 = h[i] + 2.0 * h[i - 1]
            m[i] = (w1 + w2) / (w1 / delta[i - 1] + w2 / delta[i])
    m[0] = ((2.0 * h[0] + h[1]) * delta[0] - h[0] * delta[1]) / (h[0] + h[1])
    if m[0] * delta[0] <= 0.0:
        m[0] = 0.0
    elif abs(m[0]) > 3.0 * abs(delta[0]):
        m[0] = 3.0 * delta[0]
    m[-1] = ((2.0 * h[-1] + h[-2]) * delta[-1] - h[-1] * delta[-2]) / (h[-1] + h[-2])
    if m[-1] * delta[-1] <= 0.0:
        m[-1] = 0.0
    elif abs(m[-1]) > 3.0 * abs(delta[-1]):
        m[-1] = 3.0 * delta[-1]

    idx = n - 2
    for i in range(n - 1):
        if ts[i] <= t <= ts[i + 1]:
            idx = i
            break
    hi = h[idx]
    u = (t - ts[idx]) / hi
    u2, u3 = u * u, u * u * u
    h00 = 2.0 * u3 - 3.0 * u2 + 1.0
    h10 = u3 - 2.0 * u2 + u
    h01 = -2.0 * u3 + 3.0 * u2
    h11 = u3 - u2
    return h00 * vs[idx] + h10 * hi * m[idx] + h01 * vs[idx + 1] + h11 * hi * m[idx + 1]


def _resample_pchip_curve(
    knots: Sequence[Sequence[float]],
    widths: Sequence[float],
    samples: int = 28,
) -> tuple[list[tuple[float, float, float]], list[float]]:
    """Resample 3D control knots & widths smoothly with zero overshoot."""
    ts = [i / float(len(knots) - 1) for i in range(len(knots))]
    xs = [float(p[0]) for p in knots]
    ys = [float(p[1]) for p in knots]
    zs = [float(p[2]) for p in knots]
    ws = [float(w) for w in widths]
    out_pts: list[tuple[float, float, float]] = []
    out_w: list[float] = []
    for k in range(samples):
        u = k / float(samples - 1)
        out_pts.append((
            _pchip_eval(ts, xs, u),
            _pchip_eval(ts, ys, u),
            _pchip_eval(ts, zs, u),
        ))
        out_w.append(_pchip_eval(ts, ws, u))
    return out_pts, out_w


def _offset_ribbon_edges(
    spine_points: Sequence[Sequence[float]],
    widths: Sequence[float],
    inset: float = 0.015,
) -> tuple[list[tuple[float, float, float]], list[tuple[float, float, float]]]:
    """Compute smooth left/right border spine curves matching add_drape_ribbon's frame."""
    pts = [mathutils.Vector((float(p[0]), float(p[1]), float(p[2]))) for p in spine_points]
    n = len(pts)
    ref_up = mathutils.Vector((0.0, 0.0, 1.0))

    left_edge: list[tuple[float, float, float]] = []
    right_edge: list[tuple[float, float, float]] = []
    for i in range(n):
        if i == 0:
            tan = pts[1] - pts[0]
        elif i == n - 1:
            tan = pts[-1] - pts[-2]
        else:
            tan = pts[i + 1] - pts[i - 1]
        if tan.length < 1e-6:
            tan = mathutils.Vector((1.0, 0.0, 0.0))
        tan.normalize()
        side = tan.cross(ref_up)
        if side.length < 1e-5:
            side = mathutils.Vector((0.0, 1.0, 0.0))
        side.normalize()
        half_w = max(0.02, float(widths[i]) * 0.5 - inset)
        p_l = pts[i] - side * half_w
        p_r = pts[i] + side * half_w
        left_edge.append((p_l.x, p_l.y, p_l.z))
        right_edge.append((p_r.x, p_r.y, p_r.z))
    return left_edge, right_edge


def _build_imperial_crown(mats, parent, location: Sequence[float]) -> None:
    """Multi-part Napoleonic coronation crown: beveled circlet, 8 crossed arches, orb & cross."""
    crown = sk.new_root("ImperialCrown", location=location, parent=parent)
    crown_gold = mats["crown_gold"]
    gold = mats["gold_metal"]

    # Beveled lower circlet band + pearl/jewel studs & tiny upper fleurons
    sk.add_torus(
        "Crown_BandLower",
        0.095,
        0.017,
        (0.0, 0.0, 0.0),
        crown_gold,
        parent=crown,
        major_segments=32,
        minor_segments=12,
    )
    sk.add_torus(
        "Crown_BandUpper",
        0.098,
        0.010,
        (0.0, 0.0, 0.022),
        gold,
        parent=crown,
        major_segments=32,
        minor_segments=10,
    )
    for i in range(8):
        ang = math.radians(i * 45.0)
        sx, sy = math.cos(ang) * 0.106, math.sin(ang) * 0.106
        sk.add_sphere(
            f"Crown_Jewel_{i}",
            0.010,
            (sx, sy, 0.008),
            mats["ivory_silk"] if i % 2 == 0 else mats["velvet_crimson"],
            parent=crown,
            segments=10,
            ring_count=6,
        )
        sk.add_cone(
            f"Crown_Fleuron_{i}",
            0.013,
            0.003,
            0.026,
            (sx * 0.96, sy * 0.96, 0.036),
            crown_gold,
            vertices=8,
            parent=crown,
        )

    # Subtle crimson velvet inner coronation cap
    sk.add_sphere(
        "Crown_VelvetCap",
        0.088,
        (0.0, 0.0, 0.042),
        mats["velvet_crimson_dark"],
        scale=(0.98, 0.98, 0.68),
        parent=crown,
        segments=18,
        ring_count=10,
    )

    # 8 sculpted arched ribs curving smoothly from circlet rim up to the central monde
    for i in range(8):
        ang = math.radians(i * 45.0)
        ca, sa = math.cos(ang), math.sin(ang)
        arch_pts = []
        for k in range(6):
            u = k / 5.0
            phi = u * math.pi * 0.5
            r = 0.097 * math.cos(phi) + 0.015 * math.sin(u * math.pi)
            z = 0.022 + 0.102 * math.sin(phi) + 0.010 * math.sin(u * math.pi)
            arch_pts.append((ca * r, sa * r, z))
        for k in range(len(arch_pts) - 1):
            sk.add_limb(
                f"Crown_Arch_{i}_{k}",
                arch_pts[k],
                arch_pts[k + 1],
                0.0085,
                0.0075,
                crown_gold,
                parent=crown,
                vertices=10,
            )

    # Imperial monde (orb) & delicate cross finial at apex
    sk.add_sphere(
        "Crown_Orb",
        0.023,
        (0.0, 0.0, 0.140),
        crown_gold,
        parent=crown,
        segments=14,
        ring_count=10,
    )
    sk.add_box("Crown_CrossV", (0.009, 0.009, 0.046), (0.0, 0.0, 0.178), crown_gold, parent=crown, bevel=0.002)
    sk.add_box("Crown_CrossH", (0.032, 0.009, 0.009), (0.0, 0.0, 0.184), crown_gold, parent=crown, bevel=0.002)


def _build_napoleon(mats) -> None:
    """Emperor Napoleon on Step 3 at (0.85, 0.45, 0.54) facing -X, raising the Imperial Crown."""
    root = sk.new_root("Napoleon", location=(0.85, 0.45, 0.54), yaw_deg=0.0)
    ivory = mats["ivory_silk"]
    gold = mats["gold_metal"]
    crown_gold = mats["crown_gold"]
    ermine = mats["ermine_cream"]
    crimson = mats["velvet_crimson"]

    # Shoes, white silk stockings & ivory satin breeches
    for side, sy in (("L", -0.10), ("R", 0.10)):
        sk.add_box(f"Nap_Shoe_{side}", (0.19, 0.088, 0.066), (-0.035, sy, 0.033), mats["velvet_black"], parent=root, bevel=0.016)
        sk.add_box(f"Nap_Buckle_{side}", (0.035, 0.052, 0.020), (-0.075, sy, 0.062), gold, parent=root, bevel=0.004)
        sk.add_limb(f"Nap_Calf_{side}", (0.0, sy, 0.05), (-0.01, sy, 0.47), 0.052, 0.064, ivory, parent=root)
        sk.add_limb(f"Nap_Thigh_{side}", (-0.01, sy, 0.45), (0.0, sy * 0.96, 0.91), 0.066, 0.080, ivory, parent=root)

    # Slight regal forward lean toward Joséphine (-X)
    torso = sk.new_root("Nap_TorsoPivot", location=(0.0, 0.0, 0.89), parent=root)
    torso.rotation_euler = (0.0, math.radians(-6.0), 0.0)

    # Ivory-and-gold embroidered imperial tunic & skirt hem
    sk.add_cone("Nap_TunicLower", 0.235, 0.160, 0.42, (0.0, 0.0, -0.12), ivory, vertices=22, parent=torso)
    sk.add_torus("Nap_TunicHemGold", 0.230, 0.014, (0.0, 0.0, -0.32), gold, parent=torso, major_segments=24, minor_segments=8)
    sk.add_cone("Nap_TunicUpper", 0.160, 0.186, 0.50, (0.0, 0.0, 0.25), ivory, vertices=22, parent=torso)
    sk.add_sphere("Nap_Chest", 0.175, (-0.012, 0.0, 0.37), ivory, scale=(0.74, 1.12, 0.68), parent=torso, segments=16, ring_count=10)
    # Center front gold embroidery panel & imperial sash
    sk.add_box("Nap_FrontEmbroidery", (0.032, 0.115, 0.46), (-0.158, 0.0, 0.25), mats["pale_gold_brocade"], parent=torso, bevel=0.006)
    sk.add_torus("Nap_GoldSash", 0.164, 0.022, (0.0, 0.0, 0.07), gold, parent=torso, major_segments=24, minor_segments=10)
    # Legion of Honour diagonal ribbon sculpted flush onto the oval tunic/chest (~5mm relief)
    legion_ribbon = sk.add_torus(
        "Nap_LegionRibbon",
        0.165,
        0.010,
        (0.0, 0.0, 0.27),
        crimson,
        rotation_deg=(30.0, 6.0, 0.0),
        parent=torso,
        major_segments=28,
        minor_segments=10,
    )
    legion_ribbon.scale = (1.03, 1.02, 1.0)
    sk.add_cyl("Nap_Collar", 0.088, 0.075, (0.0, 0.0, 0.515), gold, vertices=18, parent=torso)

    # Cream ermine imperial shoulder capelet & gold collar clasp
    sk.add_sphere("Nap_ErmineCape", 0.225, (0.03, 0.0, 0.455), ermine, scale=(0.90, 1.24, 0.42), parent=torso, segments=20, ring_count=10)
    sk.add_torus("Nap_CollarChain", 0.172, 0.013, (-0.02, 0.0, 0.475), crown_gold, rotation_deg=(0.0, 14.0, 0.0), parent=torso, major_segments=24, minor_segments=8)

    # Ceremonial imperial sword at left hip (-Y side facing Shot 01/02)
    sk.add_limb("Nap_SwordScabbard", (0.02, -0.20, -0.02), (0.34, -0.23, -0.56), 0.012, 0.008, mats["velvet_navy"], parent=torso, vertices=10)
    sk.add_limb("Nap_SwordHilt", (-0.06, -0.19, 0.09), (0.04, -0.20, -0.04), 0.015, 0.013, crown_gold, parent=torso, vertices=10)
    sk.add_box("Nap_SwordGuard", (0.020, 0.055, 0.016), (-0.01, -0.20, 0.02), crown_gold, parent=torso, bevel=0.003)

    # Sculpted profile head, Roman cropped dark hair & golden laurel wreath
    sk.add_cyl("Nap_Neck", 0.056, 0.125, (0.0, 0.0, 0.565), mats["skin_warm"], vertices=14, parent=torso)
    head = sk.new_root("Nap_HeadPivot", location=(-0.01, 0.0, 0.635), parent=torso)
    head.rotation_euler = (0.0, math.radians(-4.0), 0.0)
    sk.add_sphere("Nap_Head", 0.110, (0.0, 0.0, 0.048), mats["skin_warm"], scale=(1.02, 0.89, 1.14), parent=head, segments=20, ring_count=12)
    sk.add_cone("Nap_Nose", 0.020, 0.006, 0.054, (-0.110, 0.0, 0.044), mats["skin_warm"], rotation_deg=(0.0, -78.0, 0.0), vertices=10, parent=head)
    sk.add_sphere("Nap_Chin", 0.042, (-0.072, 0.0, -0.028), mats["skin_warm"], scale=(1.05, 0.85, 0.90), parent=head, segments=12, ring_count=8)
    sk.add_sphere("Nap_Hair", 0.114, (0.024, 0.0, 0.075), mats["hair_dark"], scale=(1.02, 0.96, 0.92), parent=head, segments=18, ring_count=10)

    # Golden laurel wreath band with sculpted leaves
    sk.add_torus("Nap_LaurelBand", 0.112, 0.010, (0.006, 0.0, 0.095), crown_gold, rotation_deg=(0.0, 14.0, 0.0), parent=head, major_segments=26, minor_segments=8)
    for i in range(10):
        ang = math.radians(i * 36.0)
        lx, ly = math.cos(ang) * 0.114 + 0.006, math.sin(ang) * 0.110
        lz = 0.098 - lx * 0.22
        sk.add_sphere(
            f"Nap_LaurelLeaf_{i}",
            0.017,
            (lx, ly, lz),
            crown_gold,
            scale=(1.45, 0.65, 0.85),
            rotation_deg=(0.0, 22.0, math.degrees(ang) + 90.0),
            parent=head,
            segments=8,
            ring_count=6,
        )

    # World crown target = (0.14, 0.45, 2.28) => local relative to root (0.85, 0.45, 0.54) = (-0.71, 0.0, 1.74)
    crown_local = (-0.71, 0.0, 1.74)
    _build_imperial_crown(mats, root, crown_local)

    # Articulated raised arms with wrists & palms firmly clasping the lower golden crown band
    # Zero air gap in both shaded and depth silhouettes (crown rim outer radius = 0.112 at z=1.74).
    for side, sy in (("L", -1.0), ("R", 1.0)):
        shoulder = (-0.07, sy * 0.205, 1.35)
        elbow = (-0.37, sy * 0.195, 1.59)
        wrist = (-0.648, sy * 0.108, 1.732)
        sk.add_sphere(f"Nap_Shoulder_{side}", 0.056, shoulder, ermine, parent=root, segments=12, ring_count=8)
        sk.add_limb(f"Nap_UpperArm_{side}", shoulder, elbow, 0.052, 0.044, ivory, parent=root)
        sk.add_limb(f"Nap_ForeArm_{side}", elbow, wrist, 0.044, 0.036, ivory, parent=root)
        sk.add_sphere(f"Nap_Cuff_{side}", 0.040, wrist, gold, scale=(0.72, 1.0, 1.0), parent=root, segments=10, ring_count=6)
        sk.add_sphere(f"Nap_Hand_{side}", 0.040, (-0.668, sy * 0.096, 1.738), mats["skin_warm"], scale=(1.25, 0.85, 0.95), parent=root, segments=12, ring_count=8)
        sk.add_sphere(f"Nap_HandGrip_{side}", 0.028, (-0.692, sy * 0.088, 1.724), mats["skin_warm"], scale=(1.15, 0.88, 0.85), parent=root, segments=10, ring_count=6)

    # Flowing crimson velvet imperial mantle + matching cream ermine borders behind Napoleon (+X)
    # Initial segment keeps |t0.z| < 0.85 so add_drape_ribbon spreads horizontally along Y.
    # Stays cleanly on top of Step 3 (z >= 0.54) and south of Pope's throne (y_max <= 0.61 < 0.631).
    mantle_spine = [
        (0.96, 0.45, 1.84),
        (1.18, 0.42, 1.60),
        (1.36, 0.34, 1.15),
        (1.54, 0.24, 0.78),
        (1.76, 0.16, 0.625),
        (1.88, 0.14, 0.625),
    ]
    mantle_widths = [0.42, 0.50, 0.58, 0.60, 0.60, 0.62]
    sk.add_drape_ribbon(
        "Nap_MantleCrimson",
        mantle_spine,
        mantle_widths,
        thickness=0.034,
        mat=crimson,
        cross_segments=9,
        length_subdiv=4,
        camber=0.04,
    )
    m_left, m_right = _offset_ribbon_edges(mantle_spine, mantle_widths, inset=0.02)
    sk.add_drape_ribbon(
        "Nap_MantleErmine_L",
        m_left,
        [0.08, 0.09, 0.10, 0.11, 0.11, 0.11],
        thickness=0.042,
        mat=ermine,
        cross_segments=5,
        length_subdiv=4,
        camber=0.06,
    )
    sk.add_drape_ribbon(
        "Nap_MantleErmine_R",
        m_right,
        [0.08, 0.09, 0.10, 0.11, 0.11, 0.11],
        thickness=0.042,
        mat=ermine,
        cross_segments=5,
        length_subdiv=4,
        camber=0.06,
    )
    # Rolled plush ermine tail hem resting on top step (z=0.54)
    hem_pts = [
        (1.78, -0.18, 0.610),
        (1.90, 0.06, 0.616),
        (1.86, 0.30, 0.612),
        (1.76, 0.48, 0.608),
    ]
    sk.add_drape_ribbon(
        "Nap_MantleErmineHem",
        hem_pts,
        [0.14, 0.18, 0.16, 0.12],
        thickness=0.048,
        mat=ermine,
        cross_segments=5,
        length_subdiv=3,
        camber=0.10,
    )


def _add_tasseled_cushion(name: str, location: Sequence[float], yaw_deg: float, size: Sequence[float], mats) -> None:
    """Beveled dark navy/royal-blue velvet kneeling cushion with gold piping & 4 corner tassels."""
    root = sk.new_root(name, location=location, yaw_deg=yaw_deg)
    sx, sy, sz = float(size[0]), float(size[1]), float(size[2])
    sk.add_box(f"{name}_Body", (sx, sy, sz), (0.0, 0.0, sz * 0.5), mats["velvet_royal_blue"], parent=root, bevel=min(sz * 0.38, 0.055))
    sk.add_box(f"{name}_TopTrim", (sx * 1.02, sy * 1.02, 0.018), (0.0, 0.0, sz * 0.80), mats["gold_metal"], parent=root, bevel=0.005)
    sk.add_box(f"{name}_BotTrim", (sx * 1.02, sy * 1.02, 0.016), (0.0, 0.0, sz * 0.22), mats["gold_metal"], parent=root, bevel=0.004)
    for tx_s in (-1.0, 1.0):
        for ty_s in (-1.0, 1.0):
            cx, cy = tx_s * sx * 0.52, ty_s * sy * 0.52
            sk.add_sphere(f"{name}_TasselKnot_{tx_s:+.0f}_{ty_s:+.0f}", 0.020, (cx, cy, sz * 0.45), mats["gold_metal"], parent=root, segments=8, ring_count=6)
            sk.add_cone(f"{name}_TasselSkirt_{tx_s:+.0f}_{ty_s:+.0f}", 0.024, 0.010, 0.068, (cx * 1.03, cy * 1.03, 0.034), mats["gold_metal"], vertices=10, parent=root)


def _build_josephine(mats) -> None:
    """Empress Joséphine kneeling at (-0.62, 0.42, 0.0) facing +X with S-curved crimson/ermine train."""
    _add_tasseled_cushion("Josephine_CushionRear", (-0.76, 0.42, 0.0), 0.0, (0.52, 0.46, 0.15), mats)
    _add_tasseled_cushion("Josephine_CushionFront", (-0.24, -0.04, 0.0), -20.0, (0.46, 0.40, 0.17), mats)

    root = sk.new_root("Josephine", location=(-0.62, 0.42, 0.0), yaw_deg=0.0)
    ivory = mats["ivory_silk"]
    skin = mats["skin_fair"]
    gold = mats["gold_metal"]
    crown_gold = mats["crown_gold"]
    ermine = mats["ermine_cream"]
    crimson = mats["velvet_crimson"]

    # Flowing white Empire silk gown pooled back gracefully over the kneeling cushion
    sk.add_sphere("Jos_SkirtPool", 0.30, (-0.19, 0.0, 0.21), ivory, scale=(1.55, 1.05, 0.72), parent=root, segments=22, ring_count=12)
    sk.add_cone("Jos_SkirtRise", 0.27, 0.165, 0.52, (-0.06, 0.0, 0.44), ivory, rotation_deg=(0.0, 20.0, 0.0), vertices=24, parent=root)

    torso = sk.new_root("Jos_TorsoPivot", location=(0.02, 0.0, 0.60), parent=root)
    torso.rotation_euler = (0.0, math.radians(13.0), 0.0)

    sk.add_cone("Jos_Bodice", 0.145, 0.162, 0.42, (0.0, 0.0, 0.22), ivory, vertices=22, parent=torso)
    sk.add_torus("Jos_EmpireSash", 0.156, 0.017, (0.0, 0.0, 0.24), gold, parent=torso, major_segments=24, minor_segments=8)
    sk.add_sphere("Jos_Shoulders", 0.180, (0.0, 0.0, 0.42), skin, scale=(0.74, 1.10, 0.52), parent=torso, segments=18, ring_count=10)
    # Puffed silk short sleeves
    for side, sy in (("L", -0.175), ("R", 0.175)):
        sk.add_sphere(f"Jos_PuffSleeve_{side}", 0.066, (0.0, sy, 0.42), ivory, scale=(0.95, 0.95, 0.88), parent=torso, segments=14, ring_count=8)

    # Iconic standing Medici lace ruff collar behind neck
    for i in range(-4, 5):
        ang = math.radians(i * 19.0)
        rx = -math.cos(ang) * 0.115
        ry = math.sin(ang) * 0.125
        sk.add_sphere(
            f"Jos_Ruff_{i+4}",
            0.036,
            (rx, ry, 0.505 + (4 - abs(i)) * 0.008),
            ivory,
            scale=(0.35, 0.85, 1.65),
            rotation_deg=(0.0, -18.0, -math.degrees(ang)),
            parent=torso,
            segments=10,
            ring_count=6,
        )

    # Train clasp shoulder brooch connecting crimson mantle seamlessly behind Joséphine
    sk.add_sphere("Jos_TrainClasp", 0.155, (-0.11, 0.0, 0.34), ermine, scale=(0.55, 1.38, 0.55), parent=torso, segments=16, ring_count=10)

    # Upturned head gazing gracefully toward the raised crown at (0.14, 0.45, 2.28)
    sk.add_cyl("Jos_Neck", 0.050, 0.125, (0.0, 0.0, 0.505), skin, vertices=14, parent=torso)
    head = sk.new_root("Jos_HeadPivot", location=(0.02, 0.0, 0.575), parent=torso)
    head.rotation_euler = (0.0, math.radians(-30.0), 0.0)
    sk.add_sphere("Jos_Head", 0.102, (0.0, 0.0, 0.048), skin, scale=(0.98, 0.88, 1.14), parent=head, segments=20, ring_count=12)
    sk.add_cone("Jos_Nose", 0.017, 0.005, 0.046, (0.102, 0.0, 0.044), skin, rotation_deg=(0.0, 78.0, 0.0), vertices=10, parent=head)
    sk.add_sphere("Jos_HairCap", 0.108, (-0.020, 0.0, 0.072), mats["hair_dark"], scale=(1.02, 0.96, 0.92), parent=head, segments=18, ring_count=10)
    sk.add_sphere("Jos_Chignon", 0.068, (-0.106, 0.0, 0.078), mats["hair_dark"], scale=(0.92, 1.06, 0.96), parent=head, segments=14, ring_count=8)

    # Pearl and gold diamond diadem
    sk.add_torus("Jos_DiademBand", 0.104, 0.012, (0.005, 0.0, 0.118), crown_gold, rotation_deg=(0.0, -14.0, 0.0), parent=head, major_segments=26, minor_segments=8)
    for i in range(-3, 4):
        ang = math.radians(i * 18.0)
        px = math.cos(ang) * 0.102 + 0.005
        py = math.sin(ang) * 0.102
        pz = 0.144 + (3 - abs(i)) * 0.012
        sk.add_sphere(f"Jos_DiademPearl_{i+3}", 0.014 - abs(i) * 0.0014, (px, py, pz), ivory, parent=head, segments=10, ring_count=6)

    # Graceful praying arms & clasped hands raised before chest (world ~ (-0.24, 0.42, 1.01))
    for side, sy in (("L", -1.0), ("R", 1.0)):
        shoulder = (0.02, sy * 0.165, 0.41)
        elbow = (0.15, sy * 0.125, 0.30)
        hand = (0.25, sy * 0.028, 0.47)
        sk.add_limb(f"Jos_UpperArm_{side}", shoulder, elbow, 0.042, 0.035, skin, parent=torso)
        sk.add_limb(f"Jos_ForeArm_{side}", elbow, hand, 0.034, 0.026, skin, parent=torso)
    sk.add_sphere("Jos_HandsClasped", 0.042, (0.262, 0.0, 0.482), skin, scale=(1.15, 0.78, 1.32), parent=torso, segments=12, ring_count=8)

    # Smooth monotone-cubic (PCHIP) S-curved crimson velvet + cream ermine train (28 samples, zero zigzag)
    # Soft U-bowl (~0.30..0.34), rounded crest at Lady 1 (~0.88), shallow sag (~0.77), Lady 2 (~0.84), floor sweep (~0.08).
    train_knots = [
        (-0.75, 0.42, 0.87),
        (-0.96, 0.42, 0.62),
        (-1.25, 0.45, 0.30),
        (-1.46, 0.47, 0.34),
        (-1.74, 0.47, 0.88),
        (-2.00, 0.32, 0.77),
        (-2.24, 0.14, 0.84),
        (-2.48, -0.10, 0.48),
        (-2.72, -0.24, 0.09),
    ]
    train_knot_widths = [0.44, 0.60, 0.78, 0.74, 0.54, 0.56, 0.50, 0.48, 0.44]
    train_spine, train_widths = _resample_pchip_curve(train_knots, train_knot_widths, samples=36)
    sk.add_drape_ribbon(
        "Jos_TrainCrimson",
        train_spine,
        train_widths,
        thickness=0.036,
        mat=crimson,
        cross_segments=9,
        length_subdiv=1,
        camber=0.038,
    )
    t_left, t_right = _offset_ribbon_edges(train_spine, train_widths, inset=0.012)
    border_w = _resample_pchip_curve(
        [(float(i), 0.0, 0.0) for i in range(len(train_knot_widths))],
        [0.09, 0.12, 0.15, 0.14, 0.11, 0.12, 0.11, 0.12, 0.13],
        samples=36,
    )[1]
    sk.add_drape_ribbon(
        "Jos_TrainErmine_L",
        t_left,
        border_w,
        thickness=0.044,
        mat=ermine,
        cross_segments=5,
        length_subdiv=1,
        camber=0.06,
    )
    sk.add_drape_ribbon(
        "Jos_TrainErmine_R",
        t_right,
        border_w,
        thickness=0.044,
        mat=ermine,
        cross_segments=5,
        length_subdiv=1,
        camber=0.06,
    )


def _build_ladies_in_waiting(mats) -> None:
    """2 Ladies-in-Waiting gripping and lifting Joséphine's rounded crimson/ermine train."""
    sk.add_figure(
        "LadyInWaiting_1",
        (-2.22, 0.52, 0.0),
        -98.0,
        mats,
        mats["ivory_silk"],
        height=1.65,
        style="empire_gown",
        sash_mat=mats["gold_metal"],
        trim_mat=mats["crown_gold"],
        hair_mat=mats["hair_dark"],
        hat_kind="diadem",
        lean_deg=26.0,
        head_pitch_deg=8.0,
        head_yaw_deg=-6.0,
        arm_pose="train_lift",
    )
    sk.add_figure(
        "LadyInWaiting_2",
        (-2.68, 0.16, 0.0),
        -92.0,
        mats,
        mats["pastel_champagne"],
        height=1.61,
        style="empire_gown",
        sash_mat=mats["gold_metal"],
        trim_mat=mats["gold_metal"],
        hair_mat=mats["hair_brown"],
        hat_kind="diadem",
        lean_deg=25.0,
        head_pitch_deg=6.0,
        head_yaw_deg=8.0,
        arm_pose="train_lift",
    )


def _build_pope_and_throne(mats) -> None:
    """Pope Pius VII seated on a carved gilded papal throne chair at (2.25, 0.95, 0.54) facing -X."""
    loc = (2.25, 0.95, 0.54)
    yaw = 96.0
    throne = sk.new_root("PapalThrone", location=loc, yaw_deg=yaw)
    gold = mats["gold_metal"]
    crimson = mats["velvet_crimson"]

    # Gilded carved throne frame, crimson tufted cushions, armrests & finials
    sk.add_box("Throne_SeatFrame", (0.58, 0.52, 0.08), (0.0, 0.02, 0.42), gold, parent=throne, bevel=0.018)
    sk.add_box("Throne_SeatCushion", (0.50, 0.46, 0.09), (0.0, 0.04, 0.49), crimson, parent=throne, bevel=0.028)
    sk.add_box("Throne_BackFrame", (0.58, 0.08, 0.88), (0.0, -0.22, 0.88), gold, rotation_deg=(-5.0, 0.0, 0.0), parent=throne, bevel=0.020)
    sk.add_box("Throne_BackCushion", (0.46, 0.07, 0.72), (0.0, -0.18, 0.88), crimson, rotation_deg=(-5.0, 0.0, 0.0), parent=throne, bevel=0.022)
    sk.add_torus("Throne_BackCrest", 0.22, 0.028, (0.0, -0.25, 1.33), gold, rotation_deg=(90.0, 0.0, 0.0), parent=throne, major_segments=22, minor_segments=10)
    sk.add_sphere("Throne_CrestCrossOrb", 0.032, (0.0, -0.25, 1.56), mats["crown_gold"], parent=throne, segments=12, ring_count=8)
    for sx in (-0.26, 0.26):
        sk.add_cyl(f"Throne_BackPost_{sx:+.2f}", 0.032, 1.40, (sx, -0.22, 0.70), gold, vertices=12, parent=throne)
        sk.add_sphere(f"Throne_BackFinial_{sx:+.2f}", 0.040, (sx, -0.22, 1.42), mats["crown_gold"], parent=throne, segments=10, ring_count=8)
        sk.add_cyl(f"Throne_FrontLeg_{sx:+.2f}", 0.030, 0.68, (sx, 0.24, 0.34), gold, vertices=12, parent=throne)
        sk.add_box(f"Throne_ArmRest_{sx:+.2f}", (0.068, 0.48, 0.052), (sx, 0.01, 0.68), gold, parent=throne, bevel=0.016)
    # Cross stretchers
    sk.add_box("Throne_StretcherF", (0.50, 0.045, 0.045), (0.0, 0.24, 0.16), gold, parent=throne, bevel=0.008)
    sk.add_box("Throne_StretcherB", (0.50, 0.045, 0.045), (0.0, -0.22, 0.16), gold, parent=throne, bevel=0.008)

    # Seated Pope Pius VII: white cassock, gold-embroidered cope, white zucchetto, blessing right arm
    pope = sk.add_seated_figure(
        "PopePiusVII",
        loc,
        yaw,
        mats,
        mats["ivory_silk"],
        height=1.68,
        chair_mat=None,
        hair_mat=mats["hair_silver"],
        hat_kind="zucchetto",
        arm_pose="blessing",
        cloak_mat=mats["pale_gold_brocade"],
    )
    # Add rich gold papal stole & morse clasp onto seated torso
    torso_pivot = next((c for c in pope.children if c.name.endswith("_TorsoPivot")), pope)
    sk.add_box("Pope_GoldMorse", (0.095, 0.035, 0.072), (0.0, 0.175, 0.41), mats["crown_gold"], parent=torso_pivot, bevel=0.012)
    sk.add_box("Pope_GoldStole", (0.062, 0.022, 0.46), (0.0, 0.180, 0.20), mats["pale_gold_brocade"], parent=torso_pivot, bevel=0.006)


def _build_processional_cross(mats) -> None:
    """Tall gilded processional cross rooted on floor z=0.0 at (-0.54, 1.85), rising to z=3.80m.

    Shifted deeper-left from (-0.16, 1.38) so the vertical shaft never aligns directly behind
    Napoleon's crown during the mid-arc orbit.
    """
    root = sk.new_root("ProcessionalCross", location=(-0.68, 1.44, 0.0), yaw_deg=0.0)
    gold = mats["gold_metal"]
    crown_gold = mats["crown_gold"]

    # Shaft spans floor z=0.0 up to z=3.34m + cross finial up to z=3.80m
    sk.add_cyl("ProcCross_Shaft", 0.020, 3.34, (0.0, 0.0, 1.67), gold, vertices=14, parent=root)
    sk.add_sphere("ProcCross_Knop", 0.056, (0.0, 0.0, 3.22), crown_gold, scale=(1.0, 1.0, 0.72), parent=root, segments=14, ring_count=10)
    sk.add_box("ProcCross_Vertical", (0.052, 0.040, 0.62), (0.0, 0.0, 3.49), crown_gold, parent=root, bevel=0.008)
    sk.add_box("ProcCross_Beam", (0.50, 0.040, 0.050), (0.0, 0.0, 3.54), crown_gold, parent=root, bevel=0.008)
    # Trefoil tip medallions
    for tx, tz in ((0.0, 3.78), (-0.25, 3.54), (0.25, 3.54)):
        sk.add_sphere(f"ProcCross_Tip_{tx:+.2f}_{tz:.2f}", 0.032, (tx, 0.0, tz), crown_gold, parent=root, segments=12, ring_count=8)
    # Subtle sculpted gilded corpus on front (-Y) face
    sk.add_cyl("ProcCross_CorpusTorso", 0.020, 0.18, (0.0, -0.028, 3.46), gold, vertices=10, parent=root)
    sk.add_sphere("ProcCross_CorpusHead", 0.020, (0.0, -0.030, 3.57), gold, parent=root, segments=10, ring_count=6)
    sk.add_limb("ProcCross_CorpusArmL", (0.0, -0.028, 3.52), (-0.12, -0.028, 3.56), 0.011, 0.009, gold, parent=root)
    sk.add_limb("ProcCross_CorpusArmR", (0.0, -0.028, 3.52), (0.12, -0.028, 3.56), 0.011, 0.009, gold, parent=root)


def _build_sanctuary_clergy(mats) -> int:
    """Build Archbishop, Cross-Bearer Deacon, Chaplain, 6 Bishops, 5 Cardinals & 9 Far-Right Choir."""
    count = 0

    # Tall Archbishop directly behind Napoleon-Joséphine gap on Step 2 (z=0.36)
    sk.add_figure(
        "ProcessionalArchbishop",
        (0.08, 1.55, 0.36),
        176.0,
        mats,
        mats["pale_gold_brocade"],
        height=1.84,
        style="clergy_robe",
        cloak_mat=mats["pale_gold_brocade"],
        trim_mat=mats["gold_metal"],
        hair_mat=mats["hair_silver"],
        hat_kind="mitre",
        arm_pose="hands_clasped",
    )
    count += 1

    # Deacon standing solidly on floor z=0.0 (r=3.091 > 3.05), clear of Archbishop (0.53m) & Kellermann (0.59m).
    # Rotated 95 deg so clasped hands grip the shifted ProcessionalCross shaft at (-0.68, 1.44).
    sk.add_figure(
        "CrossBearerDeacon",
        (-0.44, 1.46, 0.0),
        95.0,
        mats,
        mats["velvet_crimson_dark"],
        height=1.76,
        style="choir_surplice",
        trim_mat=mats["gold_metal"],
        hair_mat=mats["hair_dark"],
        head_yaw_deg=14.0,
        arm_pose="hands_clasped",
    )
    _build_processional_cross(mats)
    count += 1

    # Solemn Chaplain / Almoner standing on Step 3 between Archbishop and Bishops (as in painting)
    sk.add_figure(
        "SanctuaryChaplain",
        (0.62, 1.98, 0.54),
        162.0,
        mats,
        mats["velvet_black"],
        height=1.74,
        style="choir_surplice",
        hair_mat=mats["hair_silver"],
        head_yaw_deg=-8.0,
        arm_pose="hands_clasped",
    )
    count += 1

    # 6 Mitred Bishops staggered behind Pope Pius VII (Step 3 z=0.54, clear of Altar Mensa x=3.37..5.53)
    bishop_specs = [
        ("Bishop_1", (1.46, 1.88, 0.54), 138.0, 1.80, "crozier", "holding_staff", -6.0, "hair_silver"),
        ("Bishop_2", (1.88, 2.22, 0.54), 152.0, 1.76, None, "hands_clasped", 5.0, "hair_brown"),
        ("Bishop_3", (2.38, 2.02, 0.54), 146.0, 1.79, "crozier", "holding_staff", -8.0, "hair_silver"),
        ("Bishop_4", (2.82, 1.85, 0.54), 135.0, 1.75, None, "rest", 10.0, "hair_dark"),
        ("Bishop_5", (2.82, 2.48, 0.54), 155.0, 1.81, "crozier", "holding_staff", -5.0, "hair_silver"),
        ("Bishop_6", (1.44, 2.52, 0.54), 148.0, 1.77, None, "hands_clasped", 6.0, "hair_brown"),
    ]
    for name, loc, yaw, h, prop, pose, hyaw, hair_key in bishop_specs:
        sk.add_figure(
            name,
            loc,
            yaw,
            mats,
            mats["pale_gold_brocade"],
            height=h,
            style="clergy_robe",
            cloak_mat=mats["ivory_silk"] if prop is None else mats["pale_gold_brocade"],
            trim_mat=mats["gold_metal"],
            hair_mat=mats[hair_key],
            hat_kind="mitre",
            prop=prop,
            head_yaw_deg=hyaw,
            arm_pose=pose,
        )
        count += 1

    # 5 Crimson Cardinals in staggered row behind the bishops (Step 3 z=0.54, clear of Altar y=1.45..2.75)
    cardinal_specs = [
        ("Cardinal_1", (1.54, 3.06, 0.54), 162.0, 1.78, "hands_clasped", None, -5.0, "hair_silver"),
        ("Cardinal_2", (2.04, 2.84, 0.54), 168.0, 1.74, "rest", None, 7.0, "hair_brown"),
        ("Cardinal_3", (2.56, 3.12, 0.54), 158.0, 1.79, "arm_across_chest", None, -8.0, "hair_dark"),
        ("Cardinal_4", (3.06, 3.16, 0.54), 150.0, 1.75, "hands_clasped", "scroll", 6.0, "hair_silver"),
        ("Cardinal_5", (3.54, 3.18, 0.54), 146.0, 1.77, "rest", None, -4.0, "hair_brown"),
    ]
    for name, loc, yaw, h, pose, prop, hyaw, hair_key in cardinal_specs:
        sk.add_figure(
            name,
            loc,
            yaw,
            mats,
            mats["velvet_cardinal"],
            height=h,
            style="clergy_robe",
            cloak_mat=mats["velvet_crimson_dark"],
            trim_mat=mats["ivory_silk"],
            hair_mat=mats[hair_key],
            hat_kind="cardinal_cap",
            prop=prop,
            head_yaw_deg=hyaw,
            arm_pose=pose,
        )
        count += 1

    # 9 Far-Right Altar Choir Priests, Surpliced Acolytes & Ceremonial Officials (Step 3 z=0.54)
    # Tucked behind High Altar (y >= 3.16) or right of High Altar Mensa (x >= 5.96).
    right_choir_specs = [
        ("ChoirPriest_1", (4.82, 3.16, 0.54), 150.0, 1.76, "choir_surplice", "velvet_crimson", "scroll", "holding_staff", "hair_dark"),
        ("ChoirPriest_2", (5.34, 3.22, 0.54), 154.0, 1.79, "choir_surplice", "velvet_cardinal", None, "hands_clasped", "hair_silver"),
        ("ChoirPriest_3", (5.86, 3.18, 0.54), 140.0, 1.77, "clergy_robe", "velvet_black", None, "hands_clasped", "hair_brown"),
        ("ChoirPriest_4", (6.36, 2.98, 0.54), 134.0, 1.74, "clergy_robe", "velvet_black", None, "rest", "hair_dark"),
        ("Acolyte_1", (6.02, 2.38, 0.54), 122.0, 1.69, "choir_surplice", "velvet_crimson_dark", "candle", "holding_staff", "hair_brown"),
        ("Acolyte_2", (6.50, 2.24, 0.54), 118.0, 1.71, "choir_surplice", "velvet_black", "candle", "holding_staff", "hair_dark"),
        ("ChoirOfficial_1", (5.96, 1.62, 0.54), 115.0, 1.78, "clergy_robe", "velvet_crimson_dark", "scroll", "arm_across_chest", "hair_silver"),
        ("ChoirOfficial_2", (6.44, 1.44, 0.54), 112.0, 1.76, "clergy_robe", "velvet_black", None, "hands_clasped", "hair_dark"),
        ("Acolyte_3", (5.96, 0.72, 0.54), 108.0, 1.67, "choir_surplice", "velvet_crimson", "candle", "holding_staff", "hair_brown"),
    ]
    for name, loc, yaw, h, style, robe_key, prop, pose, hair_key in right_choir_specs:
        sk.add_figure(
            name,
            loc,
            yaw,
            mats,
            mats[robe_key],
            height=h,
            style=style,
            trim_mat=mats["gold_metal"] if style == "clergy_robe" else mats["ivory_silk"],
            hair_mat=mats[hair_key],
            prop=prop,
            arm_pose=pose,
            head_yaw_deg=-6.0,
        )
        count += 1

    return count


def build_heroes_and_clergy(mats) -> int:
    """Build all 28 hero & sanctuary clergy figures and return the total figure count."""
    _build_napoleon(mats)
    _build_josephine(mats)
    _build_ladies_in_waiting(mats)
    _build_pope_and_throne(mats)
    clergy_count = _build_sanctuary_clergy(mats)
    return 5 + clergy_count
