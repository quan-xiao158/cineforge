"""Shared articulated 3D assets for Guga Fighting the Tiger (Blender 5.2.1 + h3previs)."""
import math
import bpy
import h3previs as hp


def _part(obj, parent, name, color, roughness=0.5, metallic=0.0, emission=0.0):
    obj.name = name
    obj.parent = parent
    if obj.type == "MESH" and obj.data is not None:
        for poly in obj.data.polygons:
            poly.use_smooth = True
    mat = hp.make_material(
        f"{name}_Mat",
        color=color,
        roughness=roughness,
        metallic=metallic,
        emission_strength=emission,
    )
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)
    return obj


def _make_pivot(name, parent=None, location=(0.0, 0.0, 0.0), rotation_deg=(0.0, 0.0, 0.0)):
    empty = bpy.data.objects.new(name, None)
    empty.empty_display_type = "PLAIN_AXES"
    empty.empty_display_size = 0.08
    bpy.context.collection.objects.link(empty)
    if parent is not None:
        empty.parent = parent
    empty.location = tuple(float(v) for v in location)
    empty.rotation_euler = tuple(math.radians(float(a)) for a in rotation_deg)
    return empty


def _capsule(parent, name, radius, length, loc, rot_deg=(0.0, 0.0, 0.0), color=(0.7, 0.7, 0.7)):
    """Create a smooth rounded limb segment centered at `loc` along local Z."""
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=radius, depth=max(0.01, length), location=loc)
    cyl = bpy.context.active_object
    cyl.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    _part(cyl, parent, name, color)
    return cyl


def _ellipsoid(parent, name, scale, loc, rot_deg=(0.0, 0.0, 0.0), color=(0.7, 0.7, 0.7)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=1.0, location=loc)
    sph = bpy.context.active_object
    sph.scale = tuple(float(v) for v in scale)
    sph.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    _part(sph, parent, name, color)
    return sph


def set_bezier_interpolation():
    """Ensure smooth cinematic motion curves across all animated objects."""
    for action in bpy.data.actions:
        if hasattr(action, "fcurves"):
            for fc in action.fcurves:
                for kp in fc.keyframe_points:
                    kp.interpolation = "BEZIER"


def build_jingyang_ridge():
    """Build overcast Jingyang Ridge mountain slope, boulders, stepping stone, and gnarled pines."""
    # Undulating mountain slope ground
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=28, y_subdivisions=28, size=32.0, location=(0.0, 2.0, 0.0))
    ground = bpy.context.active_object
    ground.name = "JingyangSlope"
    for v in ground.data.vertices:
        # Gentle upward rise along +Y behind the fight, subtle uneven dirt relief
        slope_z = max(-0.25, (v.co.y - 1.5) * 0.09)
        undulation = 0.08 * math.sin(v.co.x * 0.7) * math.cos(v.co.y * 0.6)
        # Keep the central fight arena (-3..3, -3..3) mostly flat around z=0 for crisp contact
        dist_arena = math.hypot(v.co.x, v.co.y)
        blend = min(1.0, max(0.0, (dist_arena - 2.6) / 3.5))
        v.co.z = (slope_z + undulation) * blend
    ground.data.update()
    _part(ground, None, "JingyangSlope", (0.28, 0.21, 0.14), roughness=0.92)

    # Stepping rock for Shot 2 vaulting (placed right beside Guga's side-left)
    vault_rock = _ellipsoid(
        None,
        "VaultBoulder",
        scale=(0.48, 0.42, 0.26),
        loc=(-0.95, -0.55, 0.16),
        rot_deg=(6.0, -8.0, 22.0),
        color=(0.35, 0.34, 0.32),
    )

    # Scattered mountain rocks framing foreground & hillside
    rocks = [
        ("Rock_L1", (0.95, 0.75, 0.55), (-3.2, 2.4, 0.35), (8, 12, 30)),
        ("Rock_L2", (0.65, 0.55, 0.38), (-2.3, -1.8, 0.18), (-5, 10, -25)),
        ("Rock_R1", (0.85, 0.70, 0.48), (3.1, 1.8, 0.30), (10, -14, 40)),
        ("Rock_R2", (0.55, 0.45, 0.30), (2.4, -2.2, 0.15), (4, -6, 15)),
        ("Rock_Back1", (1.6, 1.2, 1.0), (-2.8, 7.0, 0.85), (12, 8, -15)),
        ("Rock_Back2", (1.9, 1.3, 1.1), (3.4, 6.5, 0.90), (-8, -10, 28)),
    ]
    for rname, rscale, rloc, rrot in rocks:
        _ellipsoid(None, rname, rscale, rloc, rrot, color=(0.32, 0.31, 0.29))

    # Gnarled pine trees (including right-side framing pine echoing the ink/realistic ending)
    pines = [
        ("Pine_RightHero", (2.55, 1.65, 0.0), 1.15, -18.0, True),
        ("Pine_LeftMid", (-3.1, 2.8, 0.15), 1.25, 22.0, False),
        ("Pine_BackCenter", (-0.6, 8.2, 0.65), 1.55, 8.0, False),
        ("Pine_BackRight", (4.2, 6.2, 0.45), 1.40, -25.0, False),
        ("Pine_BackLeft", (-5.0, 5.8, 0.45), 1.45, 15.0, False),
        ("Pine_FarRight", (5.8, 3.0, 0.20), 1.30, -12.0, False),
    ]
    for pname, ploc, pscale, lean_deg, hero_branch in pines:
        proot = _make_pivot(pname, location=ploc)
        # Segmented slightly curved trunk
        _capsule(proot, f"{pname}_Trunk1", 0.22 * pscale, 2.2 * pscale, (0.0, 0.0, 1.0 * pscale), (lean_deg * 0.3, lean_deg * 0.4, 0.0), (0.20, 0.14, 0.10))
        _capsule(proot, f"{pname}_Trunk2", 0.17 * pscale, 2.4 * pscale, (0.25 * pscale * math.sin(math.radians(lean_deg)), 0.0, 2.9 * pscale), (-lean_deg * 0.2, lean_deg * 0.6, 0.0), (0.19, 0.13, 0.09))
        # Pine foliage clusters
        foliage_offsets = [
            ((-0.9 * pscale, -0.3 * pscale, 3.3 * pscale), (1.15 * pscale, 0.85 * pscale, 0.42 * pscale)),
            ((0.7 * pscale, 0.2 * pscale, 4.1 * pscale), (1.30 * pscale, 0.95 * pscale, 0.48 * pscale)),
            ((-0.2 * pscale, 0.4 * pscale, 4.7 * pscale), (1.05 * pscale, 0.85 * pscale, 0.45 * pscale)),
        ]
        for idx, (floc, fscale) in enumerate(foliage_offsets):
            _ellipsoid(proot, f"{pname}_Foliage{idx}", fscale, floc, (4.0, -5.0, idx * 35.0), color=(0.14, 0.24, 0.13))
        if hero_branch:
            # Diagonal pine branch sweeping inward toward upper-right frame (matches realistic & ink art)
            _capsule(proot, f"{pname}_HeroBranch", 0.08, 2.1, (-0.75, -0.35, 2.25), (12.0, 62.0, -15.0), (0.18, 0.12, 0.08))
            _ellipsoid(proot, f"{pname}_HeroNeedles", (0.95, 0.55, 0.30), (-1.15, -0.55, 2.45), (10.0, 15.0, -20.0), color=(0.13, 0.25, 0.12))

    return {"ground": ground, "vault_rock": vault_rock}


def build_guga_boy(name="Guga", location=(0.0, 0.0, 0.0), yaw_deg=0.0):
    """
    Build an articulated 1-to-2-year-old toddler martial hero (~0.88m tall, facing +Y).
    Colors match Guga's ancient Wu Song outfit: crimson tunic, blue headband, purple sash, white pants.
    """
    SKIN = (0.92, 0.75, 0.65)
    CRIMSON = (0.62, 0.11, 0.13)
    GOLD_TRIM = (0.66, 0.52, 0.28)
    BLUE_BAND = (0.16, 0.36, 0.62)
    PURPLE_SASH = (0.44, 0.25, 0.54)
    WHITE_PANTS = (0.86, 0.84, 0.77)
    HAIR = (0.10, 0.08, 0.07)

    root = _make_pivot(name, location=location, rotation_deg=(0.0, 0.0, yaw_deg))
    pelvis = _make_pivot(f"{name}_Pelvis", parent=root, location=(0.0, 0.0, 0.36))

    # Torso (chubby toddler martial tunic)
    torso = _make_pivot(f"{name}_Torso", parent=pelvis, location=(0.0, 0.0, 0.04))
    _ellipsoid(torso, f"{name}_Chest", (0.145, 0.125, 0.165), (0.0, 0.0, 0.13), color=CRIMSON)
    # Cross-collar gold trim accent
    _ellipsoid(torso, f"{name}_Collar", (0.10, 0.095, 0.045), (0.0, 0.03, 0.25), (15.0, 0.0, 0.0), color=GOLD_TRIM)
    # Purple waist sash wrap + dynamic billowing sash tails
    _ellipsoid(torso, f"{name}_WaistSash", (0.155, 0.135, 0.05), (0.0, 0.0, 0.02), color=PURPLE_SASH)
    sash_tail = _make_pivot(f"{name}_SashTail", parent=torso, location=(0.14, -0.02, 0.02))
    _ellipsoid(sash_tail, f"{name}_SashTailMesh", (0.16, 0.05, 0.03), (0.15, -0.04, 0.02), (0.0, -12.0, -18.0), color=PURPLE_SASH)
    # Flowing tunic hem skirt
    skirt = _make_pivot(f"{name}_Skirt", parent=pelvis, location=(0.0, 0.0, 0.01))
    _ellipsoid(skirt, f"{name}_SkirtMesh", (0.185, 0.155, 0.095), (0.0, -0.01, -0.04), color=CRIMSON)

    # Head (distinctive large round toddler head ~0.24m diameter with chubby cheeks)
    head = _make_pivot(f"{name}_Head", parent=torso, location=(0.0, 0.01, 0.30))
    _ellipsoid(head, f"{name}_Cranium", (0.125, 0.125, 0.132), (0.0, 0.0, 0.115), color=SKIN)
    # Chubby baby cheeks facing +Y
    _ellipsoid(head, f"{name}_CheekL", (0.052, 0.048, 0.046), (-0.068, 0.088, 0.078), color=(0.94, 0.72, 0.64))
    _ellipsoid(head, f"{name}_CheekR", (0.052, 0.048, 0.046), (0.068, 0.088, 0.078), color=(0.94, 0.72, 0.64))
    # Tiny button nose (orientation marker facing +Y)
    _ellipsoid(head, f"{name}_Nose", (0.020, 0.022, 0.018), (0.0, 0.125, 0.095), color=SKIN)
    # Hair cap
    _ellipsoid(head, f"{name}_Hair", (0.122, 0.122, 0.095), (0.0, -0.015, 0.162), color=HAIR)
    # Blue cloth headband + trailing knot tails
    _capsule(head, f"{name}_Headband", 0.130, 0.046, (0.0, 0.002, 0.155), (5.0, 0.0, 0.0), color=BLUE_BAND)
    hb_tail = _make_pivot(f"{name}_HeadbandTail", parent=head, location=(0.12, -0.03, 0.155))
    _ellipsoid(hb_tail, f"{name}_HeadbandTailMesh", (0.10, 0.022, 0.025), (0.09, -0.02, 0.01), (0.0, -15.0, -15.0), color=BLUE_BAND)

    # Articulated Arms (chubby toddler arms + plump baby fists)
    # Local limb rest pose points DOWN (-Z)
    def _build_arm(side, sx):
        sh = _make_pivot(f"{name}_Shoulder_{side}", parent=torso, location=(sx, 0.0, 0.24))
        _capsule(sh, f"{name}_UpperArm_{side}", 0.052, 0.145, (0.0, 0.0, -0.075), color=CRIMSON)
        el = _make_pivot(f"{name}_Elbow_{side}", parent=sh, location=(0.0, 0.0, -0.145))
        _capsule(el, f"{name}_Forearm_{side}", 0.046, 0.13, (0.0, 0.0, -0.065), color=CRIMSON)
        _capsule(el, f"{name}_Cuff_{side}", 0.050, 0.035, (0.0, 0.0, -0.115), color=GOLD_TRIM)
        fist = _make_pivot(f"{name}_Fist_{side}", parent=el, location=(0.0, 0.0, -0.145))
        _ellipsoid(fist, f"{name}_FistMesh_{side}", (0.048, 0.046, 0.044), (0.0, 0.0, -0.015), color=SKIN)
        return sh, el, fist

    sh_l, el_l, fist_l = _build_arm("L", -0.16)
    sh_r, el_r, fist_r = _build_arm("R", 0.16)

    # Articulated Legs (chubby toddler martial pants)
    def _build_leg(side, sx):
        hip = _make_pivot(f"{name}_Hip_{side}", parent=pelvis, location=(sx, 0.0, -0.02))
        _capsule(hip, f"{name}_Thigh_{side}", 0.068, 0.18, (0.0, 0.0, -0.09), color=WHITE_PANTS)
        knee = _make_pivot(f"{name}_Knee_{side}", parent=hip, location=(0.0, 0.0, -0.175))
        _capsule(knee, f"{name}_Shin_{side}", 0.056, 0.16, (0.0, 0.0, -0.08), color=WHITE_PANTS)
        _ellipsoid(knee, f"{name}_Foot_{side}", (0.048, 0.072, 0.032), (0.0, 0.022, -0.165), color=(0.48, 0.34, 0.22))
        return hip, knee

    hip_l, knee_l = _build_leg("L", -0.09)
    hip_r, knee_r = _build_leg("R", 0.09)

    return {
        "root": root,
        "pelvis": pelvis,
        "torso": torso,
        "skirt": skirt,
        "sash_tail": sash_tail,
        "head": head,
        "hb_tail": hb_tail,
        "sh_l": sh_l,
        "el_l": el_l,
        "fist_l": fist_l,
        "sh_r": sh_r,
        "el_r": el_r,
        "fist_r": fist_r,
        "hip_l": hip_l,
        "knee_l": knee_l,
        "hip_r": hip_r,
        "knee_r": knee_r,
    }


def build_tiger(name="Tiger", location=(0.0, 0.0, 0.0), yaw_deg=0.0):
    """
    Build an articulated massive Siberian/Bengal tiger (~2.15m body length, ~0.92m shoulder height, facing +Y).
    """
    ORANGE = (0.85, 0.44, 0.12)
    CREAM = (0.94, 0.89, 0.80)
    STRIPE = (0.09, 0.07, 0.06)
    NOSE_PINK = (0.62, 0.28, 0.25)

    root = _make_pivot(name, location=location, rotation_deg=(0.0, 0.0, yaw_deg))
    spine = _make_pivot(f"{name}_Spine", parent=root, location=(0.0, 0.0, 0.68))

    # Muscular torso & black stripe bands
    _ellipsoid(spine, f"{name}_Ribcage", (0.31, 0.56, 0.30), (0.0, 0.16, 0.02), color=ORANGE)
    _ellipsoid(spine, f"{name}_Belly", (0.26, 0.46, 0.20), (0.0, 0.05, -0.10), color=CREAM)
    for idx, sy in enumerate((-0.30, -0.08, 0.15, 0.36)):
        _ellipsoid(spine, f"{name}_Stripe{idx}", (0.32, 0.045, 0.27), (0.0, sy, 0.05), color=STRIPE)

    # Chest / Neck / Head / Jaw
    chest = _make_pivot(f"{name}_Chest", parent=spine, location=(0.0, 0.55, 0.05))
    _ellipsoid(chest, f"{name}_Shoulders", (0.32, 0.28, 0.31), (0.0, 0.02, 0.02), color=ORANGE)

    neck = _make_pivot(f"{name}_Neck", parent=chest, location=(0.0, 0.24, 0.08))
    _capsule(neck, f"{name}_NeckMesh", 0.21, 0.34, (0.0, 0.12, 0.04), (72.0, 0.0, 0.0), color=ORANGE)

    head = _make_pivot(f"{name}_Head", parent=neck, location=(0.0, 0.26, 0.08))
    _ellipsoid(head, f"{name}_Skull", (0.21, 0.24, 0.19), (0.0, 0.10, 0.02), color=ORANGE)
    _ellipsoid(head, f"{name}_Muzzle", (0.14, 0.16, 0.10), (0.0, 0.28, -0.02), color=CREAM)
    _ellipsoid(head, f"{name}_Nose", (0.055, 0.04, 0.035), (0.0, 0.41, 0.01), color=NOSE_PINK)
    # Ears
    _ellipsoid(head, f"{name}_EarL", (0.055, 0.045, 0.065), (-0.16, 0.02, 0.17), (0, -20, 0), color=STRIPE)
    _ellipsoid(head, f"{name}_EarR", (0.055, 0.045, 0.065), (0.16, 0.02, 0.17), (0, 20, 0), color=STRIPE)
    # Forehead stripes
    _ellipsoid(head, f"{name}_BrowStripe", (0.16, 0.03, 0.06), (0.0, 0.20, 0.15), color=STRIPE)
    # Articulated roaring lower jaw
    jaw = _make_pivot(f"{name}_Jaw", parent=head, location=(0.0, 0.16, -0.08))
    _ellipsoid(jaw, f"{name}_JawMesh", (0.11, 0.14, 0.055), (0.0, 0.10, -0.02), color=CREAM)

    # Front Legs (thick powerful forelimbs & huge paws)
    def _build_front_leg(side, sx):
        sh = _make_pivot(f"{name}_FrontSh_{side}", parent=chest, location=(sx, 0.06, -0.06))
        _capsule(sh, f"{name}_FrontUpper_{side}", 0.115, 0.38, (0.0, 0.0, -0.19), color=ORANGE)
        el = _make_pivot(f"{name}_FrontEl_{side}", parent=sh, location=(0.0, 0.0, -0.36))
        _capsule(el, f"{name}_FrontLower_{side}", 0.095, 0.34, (0.0, 0.02, -0.16), color=ORANGE)
        _ellipsoid(el, f"{name}_FrontPaw_{side}", (0.125, 0.155, 0.065), (0.0, 0.08, -0.32), color=CREAM)
        return sh, el

    f_sh_l, f_el_l = _build_front_leg("L", -0.25)
    f_sh_r, f_el_r = _build_front_leg("R", 0.25)

    # Hips & Hind Legs
    hips = _make_pivot(f"{name}_Hips", parent=spine, location=(0.0, -0.52, -0.02))
    _ellipsoid(hips, f"{name}_PelvisMesh", (0.28, 0.30, 0.27), (0.0, 0.0, 0.0), color=ORANGE)

    def _build_back_leg(side, sx):
        hp_j = _make_pivot(f"{name}_BackHip_{side}", parent=hips, location=(sx, -0.04, -0.04))
        _capsule(hp_j, f"{name}_BackThigh_{side}", 0.125, 0.40, (0.0, -0.02, -0.20), (14.0, 0.0, 0.0), color=ORANGE)
        kn_j = _make_pivot(f"{name}_BackKnee_{side}", parent=hp_j, location=(0.0, -0.06, -0.36))
        _capsule(kn_j, f"{name}_BackShin_{side}", 0.085, 0.34, (0.0, 0.02, -0.16), (-10.0, 0.0, 0.0), color=ORANGE)
        _ellipsoid(kn_j, f"{name}_BackPaw_{side}", (0.105, 0.145, 0.060), (0.0, 0.07, -0.32), color=CREAM)
        return hp_j, kn_j

    b_hip_l, b_kn_l = _build_back_leg("L", -0.23)
    b_hip_r, b_kn_r = _build_back_leg("R", 0.23)

    # 4-segment articulated whipping tail (pointing -Y initially)
    t1 = _make_pivot(f"{name}_Tail1", parent=hips, location=(0.0, -0.28, 0.08))
    _capsule(t1, f"{name}_Tail1Mesh", 0.055, 0.32, (0.0, -0.16, 0.0), (90.0, 0.0, 0.0), color=ORANGE)
    t2 = _make_pivot(f"{name}_Tail2", parent=t1, location=(0.0, -0.30, 0.0))
    _capsule(t2, f"{name}_Tail2Mesh", 0.048, 0.32, (0.0, -0.16, 0.0), (90.0, 0.0, 0.0), color=STRIPE)
    t3 = _make_pivot(f"{name}_Tail3", parent=t2, location=(0.0, -0.30, 0.0))
    _capsule(t3, f"{name}_Tail3Mesh", 0.042, 0.30, (0.0, -0.15, 0.0), (90.0, 0.0, 0.0), color=ORANGE)
    t4 = _make_pivot(f"{name}_Tail4", parent=t3, location=(0.0, -0.28, 0.0))
    _capsule(t4, f"{name}_Tail4Mesh", 0.038, 0.24, (0.0, -0.12, 0.0), (90.0, 0.0, 0.0), color=STRIPE)

    return {
        "root": root,
        "spine": spine,
        "chest": chest,
        "neck": neck,
        "head": head,
        "jaw": jaw,
        "f_sh_l": f_sh_l,
        "f_el_l": f_el_l,
        "f_sh_r": f_sh_r,
        "f_el_r": f_el_r,
        "hips": hips,
        "b_hip_l": b_hip_l,
        "b_kn_l": b_kn_l,
        "b_hip_r": b_hip_r,
        "b_kn_r": b_kn_r,
        "t1": t1,
        "t2": t2,
        "t3": t3,
        "t4": t4,
    }


def setup_overcast_mountain_lighting(target=(0.0, 0.0, 0.8)):
    """Soft overcast mountain daylight matching the realistic Jingyang Ridge footage."""
    hp.add_sun(rotation_deg=(48.0, 12.0, 28.0), energy=2.6, color=(0.95, 0.96, 0.98))
    hp.setup_three_point_lighting(target=target, key_energy=900.0)
