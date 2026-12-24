"""Foreground dignitaries, Bonaparte family, left wing, and 3-tier court amphitheater.

Populates ~68 richly varied, completely static bullet-time figures matching
Jacques-Louis David's *The Coronation of Napoleon* while strictly honoring all
reserved camera corridors and the curved 3-step sanctuary dais centered at
(2.65, 1.55) (radii 3.05 / 2.70 / 2.35).
"""

from __future__ import annotations

import math

import bmesh
import bpy

import scene_kit as sk

DAIS_CENTER_X = 2.65
DAIS_CENTER_Y = 1.55
DAIS_CLEAR_RADIUS = 3.16  # 0.11m outside Step 1 outer radius (3.05m)


def _add_curved_riser(
    name: str,
    x_min: float,
    x_max: float,
    y_min: float,
    y_max: float,
    z_top: float,
    mat: bpy.types.Material,
    trim_mat: bpy.types.Material,
    *,
    samples: int = 20,
) -> bpy.types.Object:
    """Build a floor-rooted curved riser clipped cleanly outside the sanctuary dais."""
    def _clip_x_right(y: float) -> float:
        dy = y - DAIS_CENTER_Y
        if abs(dy) >= DAIS_CLEAR_RADIUS:
            return x_max
        dais_left = DAIS_CENTER_X - math.sqrt(DAIS_CLEAR_RADIUS * DAIS_CLEAR_RADIUS - dy * dy)
        return min(x_max, dais_left)

    front_pts = []
    back_pts = []
    right_pts = []
    for i in range(samples + 1):
        u = i / float(samples)
        y = y_min + (y_max - y_min) * u
        right_pts.append((_clip_x_right(y), y))

    # Build closed polygon counter-clockwise: left-front -> right-front -> right curve -> left-back
    poly = [(x_min, y_min)]
    poly.extend(right_pts)
    poly.append((x_min, y_max))
    # Deduplicate adjacent near-identical vertices
    clean_poly: list[tuple[float, float]] = []
    for pt in poly:
        if not clean_poly or math.hypot(pt[0] - clean_poly[-1][0], pt[1] - clean_poly[-1][1]) > 1e-3:
            clean_poly.append(pt)
    if math.hypot(clean_poly[0][0] - clean_poly[-1][0], clean_poly[0][1] - clean_poly[-1][1]) <= 1e-3:
        clean_poly.pop()

    bm = bmesh.new()
    bot_verts = [bm.verts.new((px, py, 0.0)) for px, py in clean_poly]
    top_verts = [bm.verts.new((px, py, z_top)) for px, py in clean_poly]
    n = len(clean_poly)
    bm.faces.new(list(reversed(bot_verts)))
    bm.faces.new(top_verts)
    for i in range(n):
        ni = (i + 1) % n
        bm.faces.new((bot_verts[i], bot_verts[ni], top_verts[ni], top_verts[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    riser_obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(riser_obj)
    sk.assign_mat(riser_obj, mat)

    # Subtle front gold edge nosing strip for crisp step readability in depth & shade
    front_x_right = _clip_x_right(y_min)
    front_pts = [(x_min, y_min), (front_x_right, y_min)]
    back_pts = [(front_x_right, y_min + 0.045), (x_min, y_min + 0.045)]
    tbm = bmesh.new()
    tb = [tbm.verts.new((px, py, z_top - 0.018)) for px, py in front_pts + back_pts]
    tt = [tbm.verts.new((px, py, z_top + 0.002)) for px, py in front_pts + back_pts]
    tbm.faces.new(list(reversed(tb)))
    tbm.faces.new(tt)
    for i in range(4):
        ni = (i + 1) % 4
        tbm.faces.new((tb[i], tb[ni], tt[ni], tt[i]))
    bmesh.ops.recalc_face_normals(tbm, faces=tbm.faces)
    tmesh = bpy.data.meshes.new(f"{name}_GoldTrim")
    tbm.to_mesh(tmesh)
    tbm.free()
    trim_obj = bpy.data.objects.new(f"{name}_GoldTrim", tmesh)
    bpy.context.collection.objects.link(trim_obj)
    sk.assign_mat(trim_obj, trim_mat)

    return riser_obj


def _build_right_foreground_marshals(mats: dict[str, bpy.types.Material]) -> int:
    """5 hero foreground silhouettes anchoring right side & framing Shot 04 wipe corridor."""
    # R1 keeps yaw near 0 so cloak/shoulders/staff stay strictly left of x=1.46;
    # R2 turns toward Napoleon (+44 deg) so left shoulder/cloak clear x=2.40.
    specs = [
        dict(
            name="Marshal_R1",
            location=(1.18, -1.65, 0.0),
            yaw_deg=1.5,
            height=1.80,
            robe_mat="velvet_black",
            cloak_mat="velvet_navy",
            sash_mat="gold_metal",
            trim_mat="gold_metal",
            hair_mat="hair_silver",
            stocking_mat="ivory_silk",
            hat_kind="bicorne",
            plume=False,
            prop="staff",
            arm_pose="holding_staff",
            head_pitch_deg=5.0,
            head_yaw_deg=18.0,
        ),
        dict(
            name="Marshal_R2",
            location=(2.68, -1.72, 0.0),
            yaw_deg=44.0,
            height=1.80,
            robe_mat="velvet_navy",
            cloak_mat="velvet_black",
            sash_mat="gold_metal",
            trim_mat="gold_metal",
            hair_mat="hair_silver",
            stocking_mat="ivory_silk",
            hat_kind="plumed_hat",
            plume=True,
            prop=None,
            arm_pose="arm_across_chest",
            head_pitch_deg=4.0,
            head_yaw_deg=-6.0,
        ),
        dict(
            name="Marshal_R3",
            location=(3.78, -1.51, 0.0),
            yaw_deg=56.0,
            height=1.79,
            robe_mat="velvet_royal_blue",
            cloak_mat="velvet_navy",
            sash_mat="gold_metal",
            trim_mat="gold_metal",
            hair_mat="hair_brown",
            stocking_mat="ivory_silk",
            hat_kind="plumed_hat",
            plume=True,
            prop="cushion",
            arm_pose="holding_cushion",
            head_pitch_deg=3.0,
            head_yaw_deg=4.0,
        ),
        dict(
            name="Marshal_R4",
            location=(4.68, -1.01, 0.0),
            yaw_deg=66.0,
            height=1.83,
            robe_mat="velvet_black",
            cloak_mat="velvet_crimson_dark",
            sash_mat="gold_metal",
            trim_mat="gold_metal",
            hair_mat="hair_dark",
            stocking_mat="ivory_silk",
            hat_kind="plumed_hat",
            plume=True,
            prop=None,
            arm_pose="rest",
            head_pitch_deg=4.0,
            head_yaw_deg=-5.0,
        ),
        dict(
            name="Marshal_R5",
            location=(5.55, -0.45, 0.0),
            yaw_deg=74.0,
            height=1.77,
            robe_mat="velvet_crimson",
            cloak_mat="velvet_cardinal",
            sash_mat="gold_metal",
            trim_mat="ermine_cream",
            hair_mat="hair_silver",
            stocking_mat="ivory_silk",
            hat_kind="bicorne",
            plume=False,
            prop="scroll",
            arm_pose="arm_across_chest",
            head_pitch_deg=2.0,
            head_yaw_deg=6.0,
        ),
    ]
    for spec in specs:
        sk.add_figure(
            spec["name"],
            spec["location"],
            spec["yaw_deg"],
            mats,
            mats[spec["robe_mat"]],
            height=spec["height"],
            style="male_court",
            cloak_mat=mats[spec["cloak_mat"]],
            sash_mat=mats[spec["sash_mat"]],
            trim_mat=mats[spec["trim_mat"]],
            hair_mat=mats[spec["hair_mat"]],
            hat_kind=spec["hat_kind"],
            plume=spec["plume"],
            stocking_mat=mats[spec["stocking_mat"]],
            prop=spec["prop"],
            head_pitch_deg=spec["head_pitch_deg"],
            head_yaw_deg=spec["head_yaw_deg"],
            arm_pose=spec["arm_pose"],
        )
    return len(specs)


def _build_left_family_and_flank(mats: dict[str, bpy.types.Material]) -> int:
    """22 figures: 5 Bonaparte sisters, Prince Napoleon-Charles, elderly cardinal,
    2 bowing cushion attendants, Joseph & Louis Bonaparte, and 11 left-flank officials/ladies.
    """
    specs = [
        # 5 Bonaparte Sisters & Princesses (pastel Empire gowns + diadems)
        dict(name="Sister_Hortense", loc=(-3.68, 0.24, 0.0), yaw=-74.0, h=1.67, style="empire_gown",
             robe="ivory_silk", sash="gold_metal", trim="gold_metal", hair="hair_brown",
             hat="diadem", head_pitch=3.0, head_yaw=10.0, pose="hands_clasped"),
        dict(name="Sister_Caroline", loc=(-4.12, 0.56, 0.0), yaw=-78.0, h=1.65, style="empire_gown",
             robe="pastel_rose", sash="gold_metal", trim="ivory_silk", hair="hair_dark",
             hat="diadem", head_pitch=2.0, head_yaw=-6.0, pose="rest"),
        dict(name="Sister_Pauline", loc=(-4.56, 0.78, 0.0), yaw=-82.0, h=1.70, style="empire_gown",
             robe="pastel_champagne", sash="gold_metal", trim="gold_metal", hair="hair_brown",
             hat="diadem", head_pitch=4.0, head_yaw=6.0, pose="arm_across_chest"),
        dict(name="Sister_Elisa", loc=(-4.98, 0.44, 0.0), yaw=-86.0, h=1.66, style="empire_gown",
             robe="pastel_blue", sash="ivory_silk", trim="gold_metal", hair="hair_dark",
             hat="diadem", head_pitch=1.0, head_yaw=-8.0, pose="hands_clasped"),
        dict(name="Sister_Julie", loc=(-5.32, 0.02, 0.0), yaw=-84.0, h=1.62, style="empire_gown",
             robe="ivory_silk", cloak="pastel_champagne", sash="gold_metal", trim="gold_metal",
             hair="hair_dark", hat="diadem", head_pitch=3.0, head_yaw=8.0, pose="rest"),

        # Little Prince Napoleon-Charles (1.05m child with crimson sash)
        dict(name="Prince_NapoleonCharles", loc=(-3.88, -0.42, 0.0), yaw=-68.0, h=1.05, style="child",
             robe="ivory_silk", sash="velvet_crimson", trim="gold_metal", hair="hair_brown",
             stocking="ivory_silk", head_pitch=10.0, head_yaw=12.0, pose="rest"),

        # Red-capped elderly cardinal / abbé
        dict(name="ElderlyCardinal", loc=(-3.20, 0.85, 0.0), yaw=-102.0, h=1.68, style="clergy_robe",
             robe="ivory_silk", cloak="velvet_cardinal", trim="ermine_cream", hair="hair_silver",
             hat="cardinal_cap", lean=5.0, head_pitch=4.0, head_yaw=-6.0, pose="hands_clasped"),

        # 2 Bowing dark-velvet cushion attendants (strictly y >= -0.36 to clear Shot 01/02 sweep)
        dict(name="CushionAttendant_1", loc=(-3.12, -0.36, 0.0), yaw=-82.0, h=1.68, style="male_court",
             robe="velvet_black", cloak="velvet_navy", sash="gold_metal", trim="gold_metal",
             hair="hair_dark", lean=20.0, head_pitch=10.0, head_yaw=6.0,
             prop="cushion", pose="holding_cushion"),
        dict(name="CushionAttendant_2", loc=(-3.46, -0.14, 0.0), yaw=-74.0, h=1.64, style="male_court",
             robe="velvet_navy", cloak="velvet_black", sash="gold_metal", trim="gold_metal",
             hair="hair_brown", lean=18.0, head_pitch=8.0, head_yaw=-5.0, pose="hands_clasped"),

        # Joseph & Louis Bonaparte in opulent gold-embroidered & crimson cloaks
        dict(name="JosephBonaparte", loc=(-5.92, -0.58, 0.0), yaw=-72.0, h=1.81, style="male_court",
             robe="ivory_silk", cloak="pale_gold_brocade", sash="velvet_crimson", trim="gold_metal",
             hair="hair_dark", stocking="ivory_silk", hat="plumed_hat", plume=True,
             head_pitch=2.0, head_yaw=6.0, pose="arm_across_chest"),
        dict(name="LouisBonaparte", loc=(-6.52, -0.78, 0.0), yaw=-68.0, h=1.79, style="male_court",
             robe="velvet_crimson", cloak="velvet_crimson_dark", sash="gold_metal", trim="gold_metal",
             hair="hair_dark", stocking="ivory_silk", hat="plumed_hat", plume=True,
             prop="staff", head_pitch=3.0, head_yaw=-4.0, pose="holding_staff"),

        # 11 Left-flank officers, marshals & ladies filling wide angles of Shot 01 & Shot 04
        dict(name="LeftLady_1", loc=(-5.68, 0.56, 0.0), yaw=-88.0, h=1.66, style="empire_gown",
             robe="pastel_rose", sash="gold_metal", hair="hair_brown", hat="diadem",
             head_yaw=6.0, pose="hands_clasped"),
        dict(name="LeftOfficer_1", loc=(-5.58, 1.18, 0.0), yaw=-96.0, h=1.86, style="male_court",
             robe="velvet_navy", cloak="velvet_crimson_dark", sash="gold_metal", trim="gold_metal",
             hair="hair_dark", hat="plumed_hat", plume=True, head_yaw=-5.0, pose="rest"),
        dict(name="LeftLady_2", loc=(-6.18, 0.16, 0.0), yaw=-80.0, h=1.64, style="empire_gown",
             robe="pastel_champagne", sash="ivory_silk", hair="hair_dark", hat="bonnet",
             head_yaw=-4.0, pose="rest"),
        dict(name="LeftOfficer_2", loc=(-6.22, 0.88, 0.0), yaw=-92.0, h=1.82, style="male_court",
             robe="velvet_black", sash="velvet_crimson", trim="gold_metal", hair="hair_brown",
             hat="bicorne", plume=True, head_yaw=4.0, pose="arm_across_chest"),
        dict(name="LeftMarshal_1", loc=(-6.88, 0.36, 0.0), yaw=-78.0, h=1.84, style="male_court",
             robe="velvet_navy", cloak="velvet_royal_blue", sash="gold_metal", trim="gold_metal",
             hair="hair_silver", hat="bicorne", plume=False, head_yaw=6.0, pose="rest"),
        dict(name="LeftLady_3", loc=(-6.75, -0.18, 0.0), yaw=-72.0, h=1.62, style="empire_gown",
             robe="pastel_blue", sash="gold_metal", hair="hair_brown", hat="diadem",
             head_yaw=8.0, pose="hands_clasped"),
        dict(name="LeftOfficer_3", loc=(-7.20, -0.92, 0.0), yaw=-62.0, h=1.81, style="male_court",
             robe="velvet_navy", cloak="velvet_black", sash="gold_metal", trim="gold_metal",
             hair="hair_dark", hat="bicorne", plume=False, prop="staff",
             head_yaw=5.0, pose="holding_staff"),
        dict(name="LeftMarshal_2", loc=(-7.42, -0.14, 0.0), yaw=-76.0, h=1.85, style="male_court",
             robe="velvet_royal_blue", cloak="velvet_navy", sash="velvet_crimson", trim="gold_metal",
             hair="hair_dark", hat="plumed_hat", plume=True, head_yaw=-6.0, pose="rest"),
        dict(name="LeftSenator_1", loc=(-7.45, 0.72, 0.0), yaw=-88.0, h=1.74, style="male_court",
             robe="velvet_crimson_dark", cloak="velvet_black", sash="gold_metal", trim="gold_metal",
             hair="hair_silver", hat=None, head_yaw=-4.0, pose="hands_clasped"),
        dict(name="LeftOfficer_4", loc=(-6.98, 1.48, 0.0), yaw=-104.0, h=1.80, style="male_court",
             robe="velvet_black", sash="gold_metal", trim="gold_metal", hair="hair_brown",
             hat="bicorne", plume=False, head_yaw=6.0, pose="rest"),
        dict(name="LeftAmbassador_1", loc=(-7.68, 1.66, 0.0), yaw=-108.0, h=1.77, style="male_court",
             robe="velvet_navy", cloak="velvet_crimson_dark", sash="gold_metal", trim="gold_metal",
             hair="hair_silver", hat="bicorne", plume=True, prop="scroll",
             head_yaw=4.0, pose="arm_across_chest"),
    ]
    for s in specs:
        sk.add_figure(
            s["name"],
            s["loc"],
            s["yaw"],
            mats,
            mats[s["robe"]],
            height=s["h"],
            style=s["style"],
            cloak_mat=mats[s["cloak"]] if s.get("cloak") else None,
            sash_mat=mats[s["sash"]] if s.get("sash") else None,
            trim_mat=mats[s["trim"]] if s.get("trim") else mats["gold_metal"],
            hair_mat=mats[s["hair"]],
            hat_kind=s.get("hat"),
            plume=bool(s.get("plume", False)),
            stocking_mat=mats[s["stocking"]] if s.get("stocking") else None,
            prop=s.get("prop"),
            lean_deg=float(s.get("lean", 0.0)),
            head_pitch_deg=float(s.get("head_pitch", 0.0)),
            head_yaw_deg=float(s.get("head_yaw", 0.0)),
            arm_pose=s.get("pose", "rest"),
        )
    return len(specs)


def _build_midground_amphitheater(mats: dict[str, bpy.types.Material]) -> int:
    """41 court figures across 3 staggered semicircular depth tiers behind Joséphine."""
    count = 0

    # Curved risers for Tier 2 (z=0.12) and Tier 3 (z=0.24), cleanly outside dais r=3.05m
    _add_curved_riser(
        "CourtRiser_Tier2",
        x_min=-5.88,
        x_max=0.15,
        y_min=2.66,
        y_max=3.86,
        z_top=0.12,
        mat=mats["velvet_green_dark"],
        trim_mat=mats["gold_metal"],
    )
    _add_curved_riser(
        "CourtRiser_Tier3",
        x_min=-5.78,
        x_max=0.60,
        y_min=3.92,
        y_max=5.58,
        z_top=0.24,
        mat=mats["step_1"],
        trim_mat=mats["gold_metal"],
    )

    hair_cycle = ("hair_dark", "hair_brown", "hair_silver", "hair_dark", "hair_brown")
    coat_tier1 = ("velvet_navy", "velvet_black", "velvet_royal_blue", "velvet_navy", "velvet_crimson_dark")
    coat_tier2 = ("velvet_black", "velvet_navy", "velvet_crimson_dark", "velvet_royal_blue", "velvet_black")
    coat_tier3 = ("velvet_navy", "velvet_royal_blue", "velvet_black", "velvet_crimson_dark", "velvet_navy")
    tier1_named = {
        2: "Marshal_Murat",
        5: "Marshal_Serurier",
        8: "Marshal_Moncey",
        10: "Marshal_Bessieres",
        12: "Marshal_Kellermann",
    }
    cushion_slots = {5, 8, 10}
    staff_slots = {2, 6}

    # Tier 1: 13 Marshals & Grand Officers at floor z=0.0 (y=1.78..2.42, clear of Archbishop at (0.08, 1.55))
    tier1_coords = [
        (-5.78, 2.04), (-5.34, 2.38), (-4.90, 1.88), (-4.47, 2.26),
        (-4.04, 1.82), (-3.61, 2.22), (-3.18, 1.80), (-2.75, 2.20),
        (-2.32, 1.84), (-1.89, 2.24), (-1.46, 1.86), (-1.04, 2.26),
        (-0.76, 1.96),
    ]
    for i, (cx, cy) in enumerate(tier1_coords):
        frac = i / float(len(tier1_coords) - 1)
        fname = tier1_named.get(i, f"CourtMarshal_T1_{i+1:02d}")
        has_cushion = i in cushion_slots
        has_staff = i in staff_slots
        prop = "cushion" if has_cushion else ("staff" if has_staff else None)
        pose = "holding_cushion" if has_cushion else ("holding_staff" if has_staff else ("arm_across_chest" if i % 3 == 0 else "rest"))
        hat = "plumed_hat" if i % 2 == 0 else "bicorne"
        sk.add_figure(
            fname,
            (cx, cy, 0.0),
            -128.0 + frac * 52.0,
            mats,
            mats[coat_tier1[i % len(coat_tier1)]],
            height=1.76 + (i % 4) * 0.035,
            style="male_court",
            cloak_mat=mats["velvet_navy"] if i % 3 == 0 else (mats["velvet_crimson_dark"] if i == 2 else None),
            sash_mat=mats["velvet_crimson"] if i % 4 == 0 else mats["gold_metal"],
            trim_mat=mats["gold_metal"],
            hair_mat=mats[hair_cycle[i % len(hair_cycle)]],
            hat_kind=hat,
            plume=(i % 2 == 0 or i in (3, 7, 11)),
            prop=prop,
            head_pitch_deg=-2.0 + (i % 3) * 3.0,
            head_yaw_deg=-10.0 + (i % 5) * 5.0,
            arm_pose=pose,
        )
        count += 1

    # Tier 2: 14 Diplomats, Senators & Generals on riser z=0.12 (y=2.85..3.70)
    for i in range(14):
        frac = i / 13.0
        cx = -5.62 + frac * 5.50
        cy = 2.95 + 0.56 * (frac ** 1.3) + (0.19 if i % 2 == 1 else -0.10)
        hat = "bicorne" if i % 3 == 0 else ("plumed_hat" if i % 4 == 1 else None)
        prop = "scroll" if i in (1, 6, 11) else None
        pose = "hands_clasped" if i % 3 == 2 else ("arm_across_chest" if i % 3 == 1 else "rest")
        sk.add_figure(
            f"CourtSenator_T2_{i+1:02d}",
            (cx, cy, 0.12),
            -142.0 + frac * 48.0,
            mats,
            mats[coat_tier2[i % len(coat_tier2)]],
            height=1.68 + (i % 5) * 0.04,
            style="male_court",
            cloak_mat=mats["velvet_black"] if i % 4 == 2 else None,
            sash_mat=mats["gold_metal"] if i % 2 == 0 else mats["velvet_crimson"],
            trim_mat=mats["gold_metal"],
            hair_mat=mats[hair_cycle[(i + 2) % len(hair_cycle)]],
            hat_kind=hat,
            plume=(hat == "plumed_hat" or (hat == "bicorne" and i % 2 == 0)),
            prop=prop,
            head_pitch_deg=-1.0 + (i % 4) * 2.0,
            head_yaw_deg=-12.0 + (i % 5) * 6.0,
            arm_pose=pose,
        )
        count += 1

    # Tier 3: 14 Ambassadors & Court Guests on riser z=0.24 (y=4.15..5.40)
    for i in range(14):
        frac = i / 13.0
        cx = -5.48 + frac * 5.82
        cy = 4.26 + 0.88 * (frac ** 1.1) + (0.21 if i % 2 == 1 else -0.10)
        is_lady = i in (1, 4, 8, 12)
        if is_lady:
            gown_mat = mats[("pastel_rose", "pastel_champagne", "pastel_blue", "ivory_silk")[i % 4]]
            sk.add_figure(
                f"CourtGuest_T3_{i+1:02d}",
                (cx, cy, 0.24),
                -152.0 + frac * 42.0,
                mats,
                gown_mat,
                height=1.60 + (i % 3) * 0.04,
                style="empire_gown",
                sash_mat=mats["gold_metal"],
                hair_mat=mats[hair_cycle[(i + 1) % len(hair_cycle)]],
                hat_kind="diadem" if i % 8 == 1 else "bonnet",
                head_pitch_deg=1.0,
                head_yaw_deg=-8.0 + (i % 4) * 5.0,
                arm_pose="hands_clasped",
            )
        else:
            hat = "plumed_hat" if i % 3 == 0 else ("bicorne" if i % 3 == 1 else None)
            sk.add_figure(
                f"CourtAmbassador_T3_{i+1:02d}",
                (cx, cy, 0.24),
                -156.0 + frac * 44.0,
                mats,
                mats[coat_tier3[i % len(coat_tier3)]],
                height=1.70 + (i % 5) * 0.042,
                style="male_court",
                sash_mat=mats["gold_metal"] if i % 2 == 0 else mats["velvet_crimson"],
                trim_mat=mats["gold_metal"],
                hair_mat=mats[hair_cycle[(i + 3) % len(hair_cycle)]],
                hat_kind=hat,
                plume=(hat == "plumed_hat"),
                prop="scroll" if i in (2, 9) else None,
                head_pitch_deg=-2.0 + (i % 3) * 2.5,
                head_yaw_deg=-10.0 + (i % 5) * 5.0,
                arm_pose="arm_across_chest" if i % 2 == 0 else "rest",
            )
        count += 1

    return count


def build_court_and_foreground(mats: dict[str, bpy.types.Material]) -> int:
    """Populate foreground marshals, left Bonaparte family/wing, and 3-tier court crowd."""
    total = 0
    total += _build_right_foreground_marshals(mats)
    total += _build_left_family_and_flank(mats)
    total += _build_midground_amphitheater(mats)
    return total
