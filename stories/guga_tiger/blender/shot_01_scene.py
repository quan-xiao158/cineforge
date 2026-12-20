"""Shot 01: Tiger prowls and charges down the mountain slope -> Whip-arc camera swing -> Guga plants martial stance and raises clenched fist ('吃我一拳!')."""
import sys
from pathlib import Path
import math
import bpy
import h3previs as hp

sys.path.insert(0, str(Path(__file__).resolve().parent))
import _guga_rig as rig

scene = hp.reset_scene(bg_color=(0.38, 0.42, 0.44))
rig.build_jingyang_ridge()
rig.setup_overcast_mountain_lighting(target=(0.0, 0.5, 0.8))

# Tiger starts further up the hillside (+Y), facing -Y toward Guga
tiger = rig.build_tiger("Tiger", location=(0.45, 5.6, 0.28), yaw_deg=185.0)
# Guga stands bravely downslope (-Y), facing +Y toward the charging tiger (clean 2.5m corridor ahead of tiger)
guga = rig.build_guga_boy("Guga", location=(-0.15, -2.35, 0.0), yaw_deg=-8.0)

# --- 1. TIGER CHARGE ANIMATION (t=0.00 -> 0.58) ---
# Stalking crouch -> explosive gallop charge -> open-jaw roar
tiger_path = [
    (0.00, (0.45, 5.60, 0.28), (5.0, 0.0, 185.0), -0.10, 5.0),
    (0.14, (0.35, 4.90, 0.24), (8.0, 0.0, 183.0), -0.16, 18.0),   # Coil crouch
    (0.28, (0.20, 3.50, 0.36), (-6.0, 0.0, 181.0), 0.04, 38.0),   # First bound stride
    (0.42, (0.08, 2.25, 0.14), (6.0, 0.0, 180.0), -0.06, 46.0),   # Heavy paw landing
    (0.56, (0.00, 1.35, 0.24), (-4.0, 0.0, 179.0), 0.02, 52.0),   # Mid-charge roar
    (1.00, (-0.05, 0.95, 0.06), (4.0, 0.0, 178.0), -0.08, 42.0),  # Halts well behind camera corridor
]
for t, loc, rot, spine_dz, jaw_deg in tiger_path:
    hp.keyframe(tiger["root"], t=t, location=loc, rotation_deg=rot)
    hp.keyframe(tiger["spine"], t=t, location=(0.0, 0.0, 0.68 + spine_dz))
    hp.keyframe(tiger["jaw"], t=t, rotation_deg=(-jaw_deg, 0.0, 0.0))

# Tiger bounding limb cycle & whipping tail
gallop_steps = [
    (0.00, (12, -18), (-10, 15), (-18, 20), (14, -15), (12, 18)),
    (0.14, (35, -45), (30, -40), (-38, 45), (-32, 42), (-20, -28)),
    (0.28, (-48, 22), (-42, 18), (44, -25), (38, -20), (26, 32)),
    (0.42, (28, -36), (22, -30), (-36, 40), (-30, 34), (-28, -34)),
    (0.56, (-52, 24), (-46, 20), (46, -24), (40, -18), (30, 36)),
    (0.78, (18, -26), (14, -22), (-22, 28), (-18, 24), (-16, -20)),
    (1.00, (-34, 16), (-28, 12), (30, -18), (25, -14), (20, 24)),
]
for t, fl, fr, bl, br, tail_yaw in gallop_steps:
    hp.keyframe(tiger["f_sh_l"], t=t, rotation_deg=(fl[0], 0.0, 0.0))
    hp.keyframe(tiger["f_el_l"], t=t, rotation_deg=(fl[1], 0.0, 0.0))
    hp.keyframe(tiger["f_sh_r"], t=t, rotation_deg=(fr[0], 0.0, 0.0))
    hp.keyframe(tiger["f_el_r"], t=t, rotation_deg=(fr[1], 0.0, 0.0))
    hp.keyframe(tiger["b_hip_l"], t=t, rotation_deg=(bl[0], 0.0, 0.0))
    hp.keyframe(tiger["b_kn_l"], t=t, rotation_deg=(bl[1], 0.0, 0.0))
    hp.keyframe(tiger["b_hip_r"], t=t, rotation_deg=(br[0], 0.0, 0.0))
    hp.keyframe(tiger["b_kn_r"], t=t, rotation_deg=(br[1], 0.0, 0.0))
    hp.keyframe(tiger["t1"], t=t, rotation_deg=(22.0, 0.0, tail_yaw[0]))
    hp.keyframe(tiger["t2"], t=t, rotation_deg=(12.0, 0.0, tail_yaw[1]))
    hp.keyframe(tiger["t3"], t=t, rotation_deg=(10.0, 0.0, -tail_yaw[0] * 0.7))

# --- 2. GUGA MARTIAL STANCE & FIST CLENCH ("吃我一拳!") (t=0.55 -> 1.00) ---
# Starts relaxed upright -> drops into sturdy toddler horse stance -> snaps right fist up & thrusts chin defiantly
hp.keyframe(guga["pelvis"], t=0.00, location=(0.0, 0.0, 0.36), rotation_deg=(0.0, 0.0, 0.0))
hp.keyframe(guga["pelvis"], t=0.56, location=(0.0, 0.0, 0.36), rotation_deg=(0.0, 0.0, 0.0))
hp.keyframe(guga["pelvis"], t=0.70, location=(0.0, -0.02, 0.31), rotation_deg=(6.0, 0.0, -8.0))  # Drops into low horse stance
hp.keyframe(guga["pelvis"], t=1.00, location=(0.0, -0.02, 0.31), rotation_deg=(8.0, 0.0, -10.0))

# Legs plant wide into cute martial stance
for t, spread in ((0.00, 4.0), (0.56, 6.0), (0.72, 22.0), (1.00, 22.0)):
    hp.keyframe(guga["hip_l"], t=t, rotation_deg=(-spread * 0.8, -spread, 0.0))
    hp.keyframe(guga["knee_l"], t=t, rotation_deg=(spread * 1.4, 0.0, 0.0))
    hp.keyframe(guga["hip_r"], t=t, rotation_deg=(-spread * 0.8, spread, 0.0))
    hp.keyframe(guga["knee_r"], t=t, rotation_deg=(spread * 1.4, 0.0, 0.0))

# Right fist chambers & punches forward-up with toddler determination while shouting "吃我一拳!"
hp.keyframe(guga["sh_r"], t=0.00, rotation_deg=(10.0, 12.0, 0.0))
hp.keyframe(guga["el_r"], t=0.00, rotation_deg=(20.0, 0.0, 0.0))
hp.keyframe(guga["sh_r"], t=0.58, rotation_deg=(22.0, 18.0, 0.0))
hp.keyframe(guga["el_r"], t=0.58, rotation_deg=(45.0, 0.0, 0.0))
hp.keyframe(guga["sh_r"], t=0.72, rotation_deg=(78.0, 16.0, -15.0))   # Chambers fist high near chest
hp.keyframe(guga["el_r"], t=0.72, rotation_deg=(95.0, 0.0, 0.0))
hp.keyframe(guga["sh_r"], t=0.86, rotation_deg=(105.0, 8.0, -8.0))    # Defiant upward-forward fist brandish
hp.keyframe(guga["el_r"], t=0.86, rotation_deg=(65.0, 0.0, 0.0))
hp.keyframe(guga["sh_r"], t=1.00, rotation_deg=(112.0, 10.0, -6.0))
hp.keyframe(guga["el_r"], t=1.00, rotation_deg=(58.0, 0.0, 0.0))

# Left guard fist & head defiant tilt + wind blowing headband/sash
hp.keyframe(guga["sh_l"], t=0.58, rotation_deg=(15.0, -14.0, 0.0))
hp.keyframe(guga["el_l"], t=0.58, rotation_deg=(35.0, 0.0, 0.0))
hp.keyframe(guga["sh_l"], t=0.78, rotation_deg=(52.0, -24.0, 12.0))
hp.keyframe(guga["el_l"], t=0.78, rotation_deg=(88.0, 0.0, 0.0))
hp.keyframe(guga["head"], t=0.56, rotation_deg=(0.0, 0.0, 0.0))
hp.keyframe(guga["head"], t=0.76, rotation_deg=(6.0, -5.0, 6.0))
hp.keyframe(guga["head"], t=0.92, rotation_deg=(10.0, -4.0, 4.0))

# Wind gusts flapping blue headband & purple sash
for idx, t in enumerate((0.0, 0.25, 0.50, 0.65, 0.80, 0.92, 1.00)):
    gust = 18.0 if idx % 2 == 0 else -10.0
    hp.keyframe(guga["hb_tail"], t=t, rotation_deg=(gust * 0.4, -10.0, -20.0 + gust))
    hp.keyframe(guga["sash_tail"], t=t, rotation_deg=(gust * 0.5, -14.0, -18.0 - gust))

# --- 3. CAMERA: LOW-ANGLE TIGER DOLLY-BACK -> WHIP-ARC SWING -> FAST HERO PUSH-IN ON GUGA ---
cam_target = bpy.data.objects.new("Shot01_CamTarget", None)
bpy.context.collection.objects.link(cam_target)

cam_data = bpy.data.cameras.new(name="H3Camera")
cam_data.lens = 32.0
cam_data.clip_start = 0.05
cam_data.clip_end = 500.0
cam_obj = bpy.data.objects.new(name="H3Camera", object_data=cam_data)
bpy.context.collection.objects.link(cam_obj)
bpy.context.scene.camera = cam_obj

c = cam_obj.constraints.new(type="TRACK_TO")
c.target = cam_target
c.track_axis = "TRACK_NEGATIVE_Z"
c.up_axis = "UP_Y"

# Phase A (0.00-0.46): Low-angle dolly back ahead of charging tiger
# Phase B (0.46-0.58): Fast whip-orbit swing around to front of Guga (facing his face)
# Phase C (0.58-1.00): Dramatic push-in to medium-close hero framing of Guga clenching fist
cam_keys = [
    # (t, cam_loc, target_loc, lens_mm)
    (0.00, (-0.30, 2.55, 0.58), (0.35, 5.40, 0.80), 36.0),
    (0.24, (-0.25, 1.45, 0.54), (0.20, 3.40, 0.78), 34.0),
    (0.45, (-0.22, 0.15, 0.48), (0.05, 2.15, 0.75), 32.0),     # Tiger charging toward lens
    (0.54, (1.45, -0.55, 0.62), (-0.08, -1.10, 0.55), 32.0),   # Fast whip-arc swing!
    (0.62, (0.34, -0.65, 0.56), (-0.15, -2.35, 0.46), 34.0),   # Snaps cleanly onto Guga's front full stance
    (0.80, (0.18, -0.92, 0.52), (-0.15, -2.35, 0.48), 36.0),   # Push-in as he plants horse stance
    (1.00, (0.10, -1.12, 0.52), (-0.15, -2.35, 0.50), 38.0),   # Crisp medium-close hero framing (Guga + fist fully visible!)
]
for t, cloc, tloc, lens in cam_keys:
    f = hp.resolve_frame(t=t)
    cam_obj.location = cloc
    cam_obj.keyframe_insert(data_path="location", frame=f)
    cam_target.location = tloc
    cam_target.keyframe_insert(data_path="location", frame=f)
    cam_data.lens = lens
    cam_data.keyframe_insert(data_path="lens", frame=f)

rig.set_bezier_interpolation()
