"""Shot 04: Guga astride the pinned tiger delivers two crisp, heavy downward baby-fist punches onto the tiger's head (with realistic impact recoil & camera punch-shake), then raises his fist high again into the iconic Wu Song pose to transform into the Chinese ink painting."""
import sys
from pathlib import Path
import bpy
import h3previs as hp

sys.path.insert(0, str(Path(__file__).resolve().parent))
import _guga_rig as rig

scene = hp.reset_scene(bg_color=(0.38, 0.42, 0.44))
rig.build_jingyang_ridge()
rig.setup_overcast_mountain_lighting(target=(0.0, 0.0, 0.52))

# Exact pinned tiger & straddling Guga placement matching Shot 03 end & keyframes/shot_04_first_realistic.png
tiger = rig.build_tiger("Tiger", location=(0.0, 0.0, 0.00), yaw_deg=-155.0)
guga = rig.build_guga_boy("Guga", location=(-0.04, -0.12, 0.39), yaw_deg=168.0)

# Base pinned tiger limbs (forepaws splayed flat on pine-needle dirt)
hp.keyframe(tiger["f_sh_l"], t=0.0, rotation_deg=(-80.0, -34.0, -18.0))
hp.keyframe(tiger["f_el_l"], t=0.0, rotation_deg=(4.0, 0.0, 0.0))
hp.keyframe(tiger["f_sh_r"], t=0.0, rotation_deg=(-84.0, 36.0, 20.0))
hp.keyframe(tiger["f_el_r"], t=0.0, rotation_deg=(4.0, 0.0, 0.0))
hp.keyframe(tiger["b_hip_l"], t=0.0, rotation_deg=(62.0, -30.0, 0.0))
hp.keyframe(tiger["b_hip_r"], t=0.0, rotation_deg=(56.0, 28.0, 0.0))

# Guga's legs locked firmly astride the tiger throughout
hp.keyframe(guga["hip_l"], t=0.0, rotation_deg=(-28.0, -58.0, 0.0))
hp.keyframe(guga["knee_l"], t=0.0, rotation_deg=(48.0, 0.0, 0.0))
hp.keyframe(guga["hip_r"], t=0.0, rotation_deg=(-28.0, 58.0, 0.0))
hp.keyframe(guga["knee_r"], t=0.0, rotation_deg=(48.0, 0.0, 0.0))

# --- 1. GUGA DOUBLE IRON-FIST PUNCHES ONTO TIGER'S HEAD -> HEROIC FIST RAISE HOLD ---
# Timeline (t = 0.0..1.0 across ~5.88s):
#   0.00 - 0.08: Iconic raised-fist hold matching realistic photo (first_frame)
#   0.08 - 0.21: PUNCH 1! Wind-up slight pull-back -> explosive downward slam right onto tiger's crown!
#   0.21 - 0.34: Rebound wind-up high overhead!
#   0.34 - 0.48: PUNCH 2! Heavy second fist slam squarely onto tiger's head!
#   0.48 - 0.64: Triumphant smooth sweep back up to iconic raised-fist Wu Song pose!
#   0.64 - 1.00: Monumental stillness as scene transforms into Liu Jiyou ink painting (last_frame)!

guga_punch_keys = [
    # (t, root_loc, torso_rot, head_rot, sh_l, el_l, sh_r, el_r)
    # Note: In Guga's local space (+Y is forward toward tiger's head, +Z is up):
    #   Negative torso X-rotation leans FORWARD toward tiger's head!
    #   Positive shoulder X-rotation swings the downward-hanging arm FORWARD (+Y) and UPWARD (+Z at 170 deg)!
    (0.00, (-0.04, -0.12, 0.39), (-10.0, -8.0, -10.0), (8.0, -8.0, 14.0), (26.0, 14.0, -8.0), 6.0, (170.0, 6.0, -18.0), 32.0),   # Raised fist start (first_frame)
    (0.08, (-0.04, -0.10, 0.41), (10.0, -12.0, -18.0), (-6.0, -8.0, 18.0), (24.0, 14.0, -8.0), 6.0, (186.0, 14.0, -24.0), 46.0), # Back-lean wind-up coil!
    (0.18, (0.04, -0.26, 0.34), (-48.0, 14.0, 18.0), (26.0, 4.0, -8.0), (42.0, 10.0, -6.0), 12.0, (68.0, -24.0, -10.0), 8.0),     # PUNCH 1 SLAM: deep forward lunge, right fist crashes straight onto tiger's head!
    (0.23, (0.03, -0.24, 0.35), (-42.0, 12.0, 14.0), (22.0, 2.0, -4.0), (38.0, 10.0, -6.0), 10.0, (74.0, -22.0, -8.0), 12.0),     # Contact crunch hold
    (0.34, (-0.05, -0.09, 0.42), (14.0, -14.0, -22.0), (-8.0, -10.0, 20.0), (22.0, 14.0, -8.0), 6.0, (190.0, 16.0, -26.0), 50.0), # Big back-lean wind-up for Punch 2!
    (0.45, (0.06, -0.29, 0.32), (-54.0, 16.0, 22.0), (30.0, 6.0, -10.0), (46.0, 10.0, -6.0), 14.0, (64.0, -26.0, -12.0), 6.0),    # PUNCH 2 HEAVY SLAM squarely onto tiger's skull!
    (0.50, (0.04, -0.25, 0.34), (-44.0, 12.0, 16.0), (24.0, 4.0, -6.0), (40.0, 10.0, -6.0), 10.0, (72.0, -22.0, -8.0), 12.0),     # Follow-through press
    (0.64, (-0.04, -0.12, 0.39), (-10.0, -8.0, -10.0), (8.0, -8.0, 14.0), (26.0, 14.0, -8.0), 6.0, (170.0, 6.0, -18.0), 32.0),   # Triumphant sweep back up to Wu Song pose!
    (1.00, (-0.04, -0.12, 0.39), (-10.0, -8.0, -10.0), (8.0, -8.0, 14.0), (26.0, 14.0, -8.0), 6.0, (170.0, 6.0, -18.0), 32.0),   # Monumental freeze matching ink painting!
]
for t, rloc, trot, hrot, shl, ell, shr, elr in guga_punch_keys:
    hp.keyframe(guga["root"], t=t, location=rloc)
    hp.keyframe(guga["torso"], t=t, rotation_deg=trot)
    hp.keyframe(guga["head"], t=t, rotation_deg=hrot)
    hp.keyframe(guga["sh_l"], t=t, rotation_deg=shl)
    hp.keyframe(guga["el_l"], t=t, rotation_deg=(ell, 0.0, 0.0))
    hp.keyframe(guga["sh_r"], t=t, rotation_deg=shr)
    hp.keyframe(guga["el_r"], t=t, rotation_deg=(elr, 0.0, 0.0))

# Dynamic headband & purple sash whip with each punch, then freeze into painting sweep
sash_keys = [
    (0.00, (4.0, -18.0, -32.0), (6.0, -22.0, -38.0)),
    (0.18, (26.0, -8.0, -12.0), (30.0, -10.0, -16.0)),   # Snaps downward with Punch 1
    (0.34, (-16.0, -24.0, -44.0), (-14.0, -28.0, -48.0)), # Streams high on wind-up
    (0.45, (30.0, -6.0, -10.0), (34.0, -8.0, -14.0)),    # Snaps downward with Punch 2
    (0.64, (6.0, -18.0, -34.0), (8.0, -22.0, -40.0)),    # Sweeps dynamically right
    (1.00, (6.0, -18.0, -34.0), (8.0, -22.0, -40.0)),    # Frozen in ink painting
]
for t, hbr, sr in sash_keys:
    hp.keyframe(guga["hb_tail"], t=t, rotation_deg=hbr)
    hp.keyframe(guga["sash_tail"], t=t, rotation_deg=sr)

# --- 2. TIGER PHYSICAL IMPACT RECOIL (HEAD SLAMMED DOWN, PAWS TWITCH, TAIL WHIPS!) ---
tiger_recoil_keys = [
    # (t, spine_z, head_rot, jaw_deg, t1_rot, t2_rot, f_sh_l_z, f_sh_r_z)
    (0.00, 0.30, (16.0, 5.0, -8.0), 4.0, (66.0, 0.0, -12.0), (44.0, 0.0, -8.0), -18.0, 20.0),
    (0.14, 0.31, (14.0, 4.0, -6.0), 8.0, (62.0, 0.0, -10.0), (42.0, 0.0, -6.0), -18.0, 20.0),
    (0.19, 0.24, (32.0, 10.0, -14.0), 28.0, (82.0, 0.0, 18.0), (54.0, 0.0, 16.0), -28.0, 30.0),  # IMPACT 1: Head & spine compressed into dirt, jaws gasp, tail snaps!
    (0.28, 0.30, (16.0, 4.0, -4.0), 16.0, (58.0, 0.0, -18.0), (38.0, 0.0, -14.0), -16.0, 18.0),  # Dizzy rebound
    (0.41, 0.31, (15.0, 5.0, -6.0), 10.0, (64.0, 0.0, -14.0), (42.0, 0.0, -10.0), -18.0, 20.0),
    (0.46, 0.22, (36.0, 12.0, -16.0), 32.0, (88.0, 0.0, 22.0), (58.0, 0.0, 18.0), -32.0, 34.0),  # IMPACT 2: Harder slam flat into pine needles!
    (0.56, 0.28, (20.0, 6.0, -10.0), 10.0, (68.0, 0.0, -14.0), (46.0, 0.0, -10.0), -20.0, 22.0), # Subdued dazed settle
    (0.64, 0.30, (16.0, 5.0, -8.0), 4.0, (66.0, 0.0, -12.0), (44.0, 0.0, -8.0), -18.0, 20.0),    # Exact pinned pose matching ink painting!
    (1.00, 0.30, (16.0, 5.0, -8.0), 4.0, (66.0, 0.0, -12.0), (44.0, 0.0, -8.0), -18.0, 20.0),
]
for t, sz, hrot, jaw, t1r, t2r, flz, frz in tiger_recoil_keys:
    hp.keyframe(tiger["spine"], t=t, location=(0.0, 0.0, sz))
    hp.keyframe(tiger["head"], t=t, rotation_deg=hrot)
    hp.keyframe(tiger["jaw"], t=t, rotation_deg=(-jaw, 0.0, 0.0))
    hp.keyframe(tiger["t1"], t=t, rotation_deg=t1r)
    hp.keyframe(tiger["t2"], t=t, rotation_deg=t2r)
    hp.keyframe(tiger["f_sh_l"], t=t, rotation_deg=(-80.0, -34.0, flz))
    hp.keyframe(tiger["f_sh_r"], t=t, rotation_deg=(-84.0, 36.0, frz))

# --- 3. CAMERA: LOCKED HERO ANGLE + CRISP PUNCH IMPACT MICRO-SHAKES -> DIGNIFIED SLOW PULL-OUT INTO INK PAINTING ---
cam_target = bpy.data.objects.new("Shot04_CamTarget", None)
bpy.context.collection.objects.link(cam_target)

cam_data = bpy.data.cameras.new(name="H3Camera")
cam_data.lens = 38.0
cam_data.clip_start = 0.05
cam_data.clip_end = 500.0
cam_obj = bpy.data.objects.new(name="H3Camera", object_data=cam_data)
bpy.context.collection.objects.link(cam_obj)
bpy.context.scene.camera = cam_obj

c = cam_obj.constraints.new(type="TRACK_TO")
c.target = cam_target
c.track_axis = "TRACK_NEGATIVE_Z"
c.up_axis = "UP_Y"

cam_keys = [
    # Starts on exact Shot 03 ending framing -> crisp punch-impact micro-shakes at t=0.19 & t=0.46 -> dignified steady hold for ink morph!
    (0.00, (0.22, -2.78, 1.60), (0.02, -0.20, 0.48), 38.0),
    (0.14, (0.20, -2.72, 1.62), (0.02, -0.20, 0.49), 38.5),
    (0.19, (0.26, -2.66, 1.50), (0.04, -0.18, 0.44), 39.0),  # Punch 1 impact jolt!
    (0.24, (0.19, -2.74, 1.62), (0.02, -0.20, 0.48), 38.5),
    (0.41, (0.20, -2.70, 1.63), (0.02, -0.20, 0.50), 39.0),
    (0.46, (0.14, -2.64, 1.48), (0.00, -0.18, 0.43), 39.5),  # Punch 2 heavier impact jolt!
    (0.52, (0.22, -2.76, 1.60), (0.02, -0.20, 0.48), 38.5),
    (0.64, (0.22, -2.78, 1.60), (0.02, -0.20, 0.48), 38.0),  # Clean heroic lock as fist returns overhead
    (1.00, (0.22, -2.84, 1.61), (0.02, -0.20, 0.48), 37.5),  # Subtle stately pull-back into ink painting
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
