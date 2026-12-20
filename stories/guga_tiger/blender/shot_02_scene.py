"""Shot 02: Tiger lunges through the air with claws out -> Guga steps off boulder and vaults high over the tiger's head -> dives down toward tiger's back."""
import sys
from pathlib import Path
import bpy
import h3previs as hp

sys.path.insert(0, str(Path(__file__).resolve().parent))
import _guga_rig as rig

scene = hp.reset_scene(bg_color=(0.38, 0.42, 0.44))
rig.build_jingyang_ridge()
rig.setup_overcast_mountain_lighting(target=(0.0, 0.0, 1.1))

# Tiger lunging from +Y toward -Y; Guga starts at -Y near VaultBoulder (-0.95, -0.55)
tiger = rig.build_tiger("Tiger", location=(0.0, 2.35, 0.06), yaw_deg=180.0)
guga = rig.build_guga_boy("Guga", location=(-0.25, -1.35, 0.0), yaw_deg=0.0)

# --- 1. TIGER EXPLOSIVE LEAPING POUNCE (t=0.00 -> 1.00) ---
tiger_keys = [
    # (t, loc, rot_deg, spine_dz, jaw_deg)
    (0.00, (0.0, 2.35, 0.06), (8.0, 0.0, 180.0), -0.14, 25.0),    # Deep coiled launch crouch
    (0.18, (0.0, 1.35, 0.52), (-22.0, 0.0, 180.0), 0.10, 58.0),   # Explosive mid-air lunge, jaws wide!
    (0.42, (0.0, -0.10, 0.68), (-8.0, 0.0, 180.0), 0.12, 62.0),   # Apex of pounce passing right beneath Guga
    (0.64, (0.0, -1.45, 0.16), (14.0, 0.0, 180.0), -0.12, 34.0),  # Heavy slam landing on empty dirt!
    (0.84, (0.0, -1.85, 0.02), (4.0, 0.0, 180.0), -0.06, 22.0),   # Skids to a halt, head snapping up in shock
    (1.00, (0.0, -1.95, 0.00), (0.0, 0.0, 180.0), -0.04, 18.0),   # Exposed back right under diving Guga
]
for t, loc, rot, dz, jaw in tiger_keys:
    hp.keyframe(tiger["root"], t=t, location=loc, rotation_deg=rot)
    hp.keyframe(tiger["spine"], t=t, location=(0.0, 0.0, 0.68 + dz))
    hp.keyframe(tiger["jaw"], t=t, rotation_deg=(-jaw, 0.0, 0.0))

# Tiger claws swiping forward mid-air -> slamming ground -> head looking up in shock
tiger_limbs = [
    # t, f_sh, f_el, b_hip, b_kn, neck_pitch, tail_pitch
    (0.00, (38, -50), (-42, 48), 5.0, 15.0),
    (0.18, (-75, 24), (58, -28), -12.0, -12.0),   # Forepaws stretched straight forward to grab!
    (0.42, (-68, 32), (48, -22), -6.0, -18.0),
    (0.64, (14, -22), (-26, 36), 12.0, 26.0),     # Impact absorption on landing
    (0.84, (6, -12), (-14, 18), -32.0, 38.0),     # Looks upward in shock at airborne toddler!
    (1.00, (8, -14), (-16, 20), -28.0, 44.0),
]
for t, front, back, neck_p, tail_p in tiger_limbs:
    hp.keyframe(tiger["f_sh_l"], t=t, rotation_deg=(front[0], -12.0, 0.0))
    hp.keyframe(tiger["f_el_l"], t=t, rotation_deg=(front[1], 0.0, 0.0))
    hp.keyframe(tiger["f_sh_r"], t=t, rotation_deg=(front[0] - 6.0, 12.0, 0.0))
    hp.keyframe(tiger["f_el_r"], t=t, rotation_deg=(front[1], 0.0, 0.0))
    hp.keyframe(tiger["b_hip_l"], t=t, rotation_deg=(back[0], 0.0, 0.0))
    hp.keyframe(tiger["b_kn_l"], t=t, rotation_deg=(back[1], 0.0, 0.0))
    hp.keyframe(tiger["b_hip_r"], t=t, rotation_deg=(back[0], 0.0, 0.0))
    hp.keyframe(tiger["b_kn_r"], t=t, rotation_deg=(back[1], 0.0, 0.0))
    hp.keyframe(tiger["neck"], t=t, rotation_deg=(neck_p, 0.0, 0.0))
    hp.keyframe(tiger["t1"], t=t, rotation_deg=(tail_p, 0.0, 12.0))
    hp.keyframe(tiger["t2"], t=t, rotation_deg=(tail_p * 0.6, 0.0, -16.0))

# --- 2. GUGA BOULDER-VAULT & AERIAL SOMERSAULT OVER TIGER'S HEAD (t=0.00 -> 1.00) ---
# Side-steps onto VaultBoulder -> springs 1.95m high right over the leaping tiger -> descends onto tiger's back
guga_flight = [
    # (t, loc, root_rot_deg)
    (0.00, (-0.25, -1.35, 0.00), (6.0, 0.0, 0.0)),        # Martial stance facing tiger
    (0.14, (-0.82, -0.68, 0.34), (16.0, -14.0, -25.0)),   # Agile side-step push-off from VaultBoulder!
    (0.32, (-0.38, -0.45, 1.55), (-18.0, 12.0, -10.0)),   # Launching skyward past the tiger's claws
    (0.50, (-0.08, -0.75, 1.98), (-32.0, 4.0, 165.0)),    # HEROIC APEX high above tiger's head, spinning to face front!
    (0.72, (-0.02, -1.42, 1.68), (-10.0, 0.0, 178.0)),    # Poised mid-air descent over tiger's spine
    (0.90, (0.00, -1.78, 1.12), (8.0, 0.0, 180.0)),       # Diving down with legs spread to straddle
    (1.00, (0.00, -1.86, 0.84), (10.0, 0.0, 180.0)),      # Touchdown moment onto tiger's back!
]
for t, loc, rot in guga_flight:
    hp.keyframe(guga["root"], t=t, location=loc, rotation_deg=rot)

# Dynamic martial arts airborne limb poses (tuck -> heroic airborne spread -> riding straddle)
guga_poses = [
    # t, sh_l, el_l, sh_r, el_r, hip_spread, knee_bend
    (0.00, (48, -22), 75, (82, 16), 70, 18, 25),
    (0.14, (65, -35), 90, (-35, 28), 65, 26, 62),         # Explosive crouch on boulder
    (0.32, (115, -45), 60, (135, 38), 55, 38, 82),        # Tuck jump surging upward
    (0.50, (92, -55), 55, (152, 24), 48, 48, 72),         # Dramatic mid-air martial arts hero pose!
    (0.72, (74, -40), 50, (142, 22), 55, 42, 48),         # Aiming left hand down, right fist poised high
    (1.00, (58, -22), 35, (138, 18), 58, 46, 52),         # Straddling touchdown pose
]
for t, shl, ell, shr, elr, hsp, kb in guga_poses:
    hp.keyframe(guga["sh_l"], t=t, rotation_deg=(shl[0], shl[1], 0.0))
    hp.keyframe(guga["el_l"], t=t, rotation_deg=(ell, 0.0, 0.0))
    hp.keyframe(guga["sh_r"], t=t, rotation_deg=(shr[0], shr[1], 0.0))
    hp.keyframe(guga["el_r"], t=t, rotation_deg=(elr, 0.0, 0.0))
    hp.keyframe(guga["hip_l"], t=t, rotation_deg=(-kb * 0.6, -hsp, 0.0))
    hp.keyframe(guga["knee_l"], t=t, rotation_deg=(kb, 0.0, 0.0))
    hp.keyframe(guga["hip_r"], t=t, rotation_deg=(-kb * 0.6, hsp, 0.0))
    hp.keyframe(guga["knee_r"], t=t, rotation_deg=(kb, 0.0, 0.0))

# Flowing sash & headband streaming violently in the air
for idx, t in enumerate((0.0, 0.20, 0.40, 0.55, 0.75, 1.0)):
    flutter = 28.0 if idx % 2 == 0 else -18.0
    hp.keyframe(guga["hb_tail"], t=t, rotation_deg=(flutter * 0.5, -20.0, -35.0 + flutter))
    hp.keyframe(guga["sash_tail"], t=t, rotation_deg=(flutter * 0.6, -24.0, -30.0 - flutter))

# --- 3. CAMERA: LOW-ANGLE ACTION TRACKING -> RISING HEROIC ARC UNDER AIRBORNE GUGA ---
cam_target = bpy.data.objects.new("Shot02_CamTarget", None)
bpy.context.collection.objects.link(cam_target)

cam_data = bpy.data.cameras.new(name="H3Camera")
cam_data.lens = 28.0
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
    # Wide side-low standoff framing BOTH tiger (right) and Guga (left) at t=0 -> rising heroic arc under airborne vault -> front descent!
    (0.00, (5.25, -0.10, 0.92), (-0.15, 0.25, 0.58), 24.0),
    (0.20, (3.85, -0.55, 0.64), (-0.25, -0.05, 0.95), 26.0),  # Low upward angle emphasizing vault height
    (0.48, (2.45, -2.35, 0.78), (-0.08, -0.55, 1.38), 28.0),  # Heroic rising arc capturing toddler soaring over tiger!
    (0.76, (1.45, -3.55, 1.35), (0.00, -1.55, 1.18), 30.0),   # Sweeping around to front as Guga dives down
    (1.00, (1.05, -3.95, 1.42), (0.00, -1.85, 0.85), 32.0),   # Landing framing directly leading into Shot 03!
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
