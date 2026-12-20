"""Shot 03: Guga lands astride tiger -> Tiger thrashes wildly -> Guga's chubby left hand slams tiger's head flat to ground -> 110-deg heroic orbit landing cleanly on the exact realistic painting pose!"""
import sys
from pathlib import Path
import bpy
import h3previs as hp

sys.path.insert(0, str(Path(__file__).resolve().parent))
import _guga_rig as rig

scene = hp.reset_scene(bg_color=(0.38, 0.42, 0.44))
rig.build_jingyang_ridge()
rig.setup_overcast_mountain_lighting(target=(0.0, 0.0, 0.65))

# Tiger angled slightly toward bottom-right of camera (yaw=-155 deg -> faces -Y/+X, matching realistic & ink art!)
tiger = rig.build_tiger("Tiger", location=(0.0, 0.0, 0.02), yaw_deg=-155.0)
# Guga straddles the tiger's back, facing toward the camera (yaw=168 deg -> right arm on viewer's left, left arm pressing tiger's head!)
guga = rig.build_guga_boy("Guga", location=(-0.06, -0.05, 0.72), yaw_deg=168.0)

# --- 1. TIGER WILD BUCKING -> SUDDEN CRUSHED SUBMISSION ON PINE-NEEDLE DIRT ---
tiger_motion = [
    # (t, root_loc, root_rot_deg, spine_z, head_rot_deg, jaw_deg)
    (0.00, (0.00, 0.00, 0.04), (6.0, 0.0, -155.0), 0.66, (-15.0, 0.0, 0.0), 42.0),      # Impact shock of toddler landing
    (0.16, (0.06, -0.08, 0.14), (-14.0, 12.0, -142.0), 0.76, (-24.0, -18.0, 26.0), 55.0), # Violent buck upward & left thrash!
    (0.32, (-0.08, 0.06, 0.12), (-10.0, -14.0, -168.0), 0.74, (-18.0, 20.0, -28.0), 52.0), # Violent right thrash!
    (0.48, (0.04, -0.04, 0.08), (-6.0, 6.0, -152.0), 0.68, (-8.0, -8.0, 12.0), 38.0),    # Guga's left hand locks onto tiger crown
    (0.64, (0.00, 0.00, 0.00), (4.0, 0.0, -155.0), 0.34, (14.0, 4.0, -6.0), 12.0),       # SLAMMED FLAT to ground by toddler palm!
    (0.76, (0.00, 0.00, 0.00), (2.0, 0.0, -155.0), 0.31, (16.0, 5.0, -8.0), 6.0),        # Heavy dust-puff settle, defeated look
    (1.00, (0.00, 0.00, 0.00), (2.0, 0.0, -155.0), 0.30, (16.0, 5.0, -8.0), 4.0),        # Exact pinned posture matching realistic photo!
]
for t, loc, rot, sz, hrot, jaw in tiger_motion:
    hp.keyframe(tiger["root"], t=t, location=loc, rotation_deg=rot)
    hp.keyframe(tiger["spine"], t=t, location=(0.0, 0.0, sz))
    hp.keyframe(tiger["head"], t=t, rotation_deg=hrot)
    hp.keyframe(tiger["jaw"], t=t, rotation_deg=(-jaw, 0.0, 0.0))

# Tiger limbs: frantic pawing -> splayed flat out in defeat (right forepaw stretched bottom-left, tail curved high top-right!)
tiger_limb_keys = [
    # t, fl_sh, fr_sh, bl_hip, br_hip, t1, t2, t3
    (0.00, (18, -10, 0), (14, 10, 0), (-20, 0, 0), (-18, 0, 0), (25, 0, -25), (18, 0, -20), (14, 0, -10)),
    (0.16, (-45, -24, 0), (-15, 22, 0), (24, 0, 0), (-10, 0, 0), (42, 0, 38), (28, 0, 32), (22, 0, 20)),
    (0.32, (-18, -18, 0), (-48, 28, 0), (-12, 0, 0), (26, 0, 0), (38, 0, -42), (30, 0, -35), (24, 0, -22)),
    (0.48, (-26, -22, 0), (-24, 24, 0), (12, 0, 0), (10, 0, 0), (36, 0, 22), (24, 0, 18), (18, 0, 12)),
    # Flattened submission pose matching realistic & ink art: front paws splayed forward-outward, tail curled high behind!
    (0.64, (-78, -32, -16), (-82, 34, 18), (58, -28, 0), (52, 26, 0), (54, 0, -18), (38, 0, -14), (24, 0, -8)),
    (0.82, (-80, -34, -18), (-84, 36, 20), (62, -30, 0), (56, 28, 0), (62, 0, -14), (42, 0, -10), (20, 0, -4)),
    (1.00, (-80, -34, -18), (-84, 36, 20), (62, -30, 0), (56, 28, 0), (66, 0, -12), (44, 0, -8), (18, 0, -4)),
]
for t, fl, fr, bl, br, t1r, t2r, t3r in tiger_limb_keys:
    hp.keyframe(tiger["f_sh_l"], t=t, rotation_deg=fl)
    hp.keyframe(tiger["f_el_l"], t=t, rotation_deg=(12.0 if t < 0.55 else 4.0, 0.0, 0.0))
    hp.keyframe(tiger["f_sh_r"], t=t, rotation_deg=fr)
    hp.keyframe(tiger["f_el_r"], t=t, rotation_deg=(14.0 if t < 0.55 else 4.0, 0.0, 0.0))
    hp.keyframe(tiger["b_hip_l"], t=t, rotation_deg=bl)
    hp.keyframe(tiger["b_hip_r"], t=t, rotation_deg=br)
    hp.keyframe(tiger["t1"], t=t, rotation_deg=t1r)
    hp.keyframe(tiger["t2"], t=t, rotation_deg=t2r)
    hp.keyframe(tiger["t3"], t=t, rotation_deg=t3r)

# --- 2. GUGA RIDING THRASH -> LEFT-HAND HEAD-PIN SLAM -> HIGH HEROIC RIGHT FIST POSE ---
guga_ride = [
    # (t, loc, rot_deg, torso_rot_deg, head_rot_deg)
    (0.00, (-0.06, -0.05, 0.72), (10.0, 0.0, 168.0), (14.0, 0.0, 0.0), (-6.0, 0.0, 0.0)),
    (0.16, (0.04, -0.10, 0.88), (-12.0, 16.0, 178.0), (18.0, -12.0, -10.0), (-4.0, 8.0, 10.0)),   # Bucked up but clamping tight!
    (0.32, (-0.12, 0.04, 0.84), (-8.0, -16.0, 156.0), (20.0, 12.0, 10.0), (-2.0, -8.0, -10.0)),    # Thrashing side to side
    (0.48, (-0.05, -0.06, 0.76), (8.0, 4.0, 168.0), (24.0, 0.0, 0.0), (4.0, -4.0, 4.0)),           # Leans forward, locking left hand onto tiger head
    (0.64, (-0.04, -0.12, 0.42), (6.0, -2.0, 168.0), (18.0, -6.0, -8.0), (8.0, -6.0, 8.0)),        # Rides tiger straight down to the dirt!
    (0.84, (-0.04, -0.12, 0.39), (4.0, -3.0, 168.0), (12.0, -8.0, -10.0), (8.0, -8.0, 12.0)),      # Raises right iron fist high overhead!
    (1.00, (-0.04, -0.12, 0.39), (4.0, -3.0, 168.0), (10.0, -8.0, -10.0), (8.0, -8.0, 14.0)),      # Holds iconic Wu Song fist pose!
]
for t, loc, rot, trot, hrot in guga_ride:
    hp.keyframe(guga["root"], t=t, location=loc, rotation_deg=rot)
    hp.keyframe(guga["torso"], t=t, rotation_deg=trot)
    hp.keyframe(guga["head"], t=t, rotation_deg=hrot)

# Straddling legs clamped tightly around tiger's ribs
for t, hsp in ((0.00, 46.0), (0.32, 42.0), (0.64, 56.0), (1.00, 58.0)):
    hp.keyframe(guga["hip_l"], t=t, rotation_deg=(-28.0, -hsp, 0.0))
    hp.keyframe(guga["knee_l"], t=t, rotation_deg=(48.0, 0.0, 0.0))
    hp.keyframe(guga["hip_r"], t=t, rotation_deg=(-28.0, hsp, 0.0))
    hp.keyframe(guga["knee_r"], t=t, rotation_deg=(48.0, 0.0, 0.0))

# Arms: Left hand reaches forward-down & firmly pins tiger skull crown; Right arm chambers -> skyrockets overhead into heroic fist!
arm_keys = [
    # t, sh_l, el_l, sh_r, el_r
    (0.00, (48, -16, 0), 30, (92, 22, 0), 68),
    (0.16, (58, -22, 0), 22, (62, 36, 0), 82),        # Gripping tiger fur during bucking
    (0.32, (52, -16, 0), 26, (78, 30, 0), 75),
    (0.48, (46, -6, 0), 14, (42, 24, 0), 96),         # Left hand locks crown; right fist cocks low to wind up
    (0.64, (24, 14, -8), 8, (125, 16, -10), 68),      # Left palm slams downward straight onto tiger crown; right fist surging up!
    (0.84, (20, 16, -10), 6, (166, 8, -16), 34),      # Left fist planted solidly on tiger head, right fist raised high above head!
    (1.00, (18, 16, -10), 5, (170, 6, -18), 32),      # Iconic Wu Song pose matching realistic photo!
]
for t, shl, ell, shr, elr in arm_keys:
    hp.keyframe(guga["sh_l"], t=t, rotation_deg=shl)
    hp.keyframe(guga["el_l"], t=t, rotation_deg=(ell, 0.0, 0.0))
    hp.keyframe(guga["sh_r"], t=t, rotation_deg=shr)
    hp.keyframe(guga["el_r"], t=t, rotation_deg=(elr, 0.0, 0.0))

# Purple sash & blue headband streaming dramatically to viewer's right!
for idx, t in enumerate((0.0, 0.22, 0.48, 0.64, 0.82, 1.00)):
    gust = 24.0 if idx % 2 == 0 else -10.0
    hp.keyframe(guga["hb_tail"], t=t, rotation_deg=(gust * 0.3, -18.0, -32.0 + gust))
    hp.keyframe(guga["sash_tail"], t=t, rotation_deg=(gust * 0.4, -22.0, -38.0 - gust * 0.6))

# --- 3. CAMERA: 110-DEG HEROIC ORBIT + IMPACT MICRO-SHAKE -> FINAL FRAME LOCKED TO REALISTIC PHOTO ---
cam_target = bpy.data.objects.new("Shot03_CamTarget", None)
bpy.context.collection.objects.link(cam_target)

cam_data = bpy.data.cameras.new(name="H3Camera")
cam_data.lens = 35.0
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
    # Sweeps from dynamic front-right side angle during bucking -> around to front slightly high-angle matching realistic photo!
    (0.00, (2.65, -1.75, 1.42), (0.00, 0.00, 0.72), 32.0),
    (0.24, (2.35, -2.25, 1.52), (0.02, -0.04, 0.78), 34.0),
    (0.48, (1.55, -2.65, 1.58), (-0.02, -0.06, 0.65), 35.0),
    (0.64, (0.58, -2.95, 1.48), (-0.02, -0.10, 0.48), 36.0),  # Impact drop on slam
    (0.68, (0.50, -2.88, 1.60), (-0.02, -0.10, 0.54), 36.0),  # Subtle kinetic rebound shake
    (0.84, (0.28, -2.85, 1.62), (0.02, -0.18, 0.48), 37.0),   # Heroic push-in as fist rises
    (1.00, (0.22, -2.78, 1.60), (0.02, -0.20, 0.48), 38.0),   # Full tiger head + paws + Guga fist framed to match realistic photo!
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
