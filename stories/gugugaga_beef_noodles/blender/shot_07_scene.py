"""Blender 5.2.1 3D spatial previs for gugugaga_beef_noodles shot_07.

Blocks out:
- Exterior blue-hour police station steps, porch landing, handrails, signboard, and ajar wood-framed
  double doors (open air in glass panes so Z-depth cleanly sees into the duty room).
- Interior duty room desk layout matching untouched shot_09: dark-brown desk set back inside
  (NOT pressed against the glass door), green banker's lamp left, noodle bowl center, red thermos right,
  Officer Zhang seated behind the desk facing the doorway.
- Toddler Gugugaga walking from screen-left, stopping to sniff at the bottom step, climbing onto the
  porch landing beside the left wooden door frame, and peering inward toward Officer Zhang.
"""

import math
import bpy
import h3previs as hp

scene = hp.reset_scene(bg_color=(0.04, 0.06, 0.12))

# Exterior sidewalk ground (z = 0.0)
hp.add_ground(size=30.0, z=0.0, color=(0.12, 0.14, 0.18))

# 3 worn concrete steps rising from sidewalk (z=0.0) to porch landing (z=0.45)
hp.add_box("Step1", size=(3.10, 0.34, 0.15), location=(0.0, -0.78, 0.075), color=(0.30, 0.32, 0.36))
hp.add_box("Step2", size=(3.10, 0.34, 0.30), location=(0.0, -0.44, 0.15), color=(0.32, 0.34, 0.38))
hp.add_box("PorchLanding", size=(3.10, 0.96, 0.45), location=(0.0, 0.20, 0.225), color=(0.36, 0.37, 0.40))

# Flanking metal handrails (slim posts + top rail)
for side, sx in (("L", -1.48), ("R", 1.48)):
    hp.add_cylinder(f"RailPostFront_{side}", radius=0.03, depth=0.95, location=(sx, -0.82, 0.475), color=(0.25, 0.30, 0.32))
    hp.add_cylinder(f"RailPostBack_{side}", radius=0.03, depth=0.95, location=(sx, 0.45, 0.925), color=(0.25, 0.30, 0.32))
    hp.add_box(f"RailBar_{side}", size=(0.05, 1.38, 0.05), location=(sx, -0.18, 1.18), rotation_deg=(20.0, 0.0, 0.0), color=(0.28, 0.33, 0.35))

# Exterior facade wall around the double doorway opening (x in [-1.18, 1.18], z in [0.45, 2.70])
hp.add_box("FacadeLeft", size=(2.60, 0.24, 3.60), location=(-2.48, 0.65, 1.80), color=(0.68, 0.68, 0.64))
hp.add_box("FacadeRight", size=(2.80, 0.24, 3.60), location=(2.58, 0.65, 1.80), color=(0.68, 0.68, 0.64))
hp.add_box("FacadeHeader", size=(2.36, 0.24, 0.90), location=(0.0, 0.65, 3.15), color=(0.66, 0.66, 0.62))
hp.add_box("CanopyOverhang", size=(4.00, 1.10, 0.16), location=(0.0, 0.12, 2.78), color=(0.45, 0.46, 0.48))

# Glowing vertical "公安派出所" lightbox sign on right exterior wall
hp.add_box("PoliceSign", size=(0.42, 0.18, 1.15), location=(1.68, 0.44, 1.98), color=(0.75, 0.88, 1.0), emission_strength=2.2)

# Ajar dark-wood doorway stiles (NO glass panes so depth pass sees straight inside!)
hp.add_box("DoorJambL", size=(0.10, 0.26, 2.25), location=(-1.14, 0.65, 1.575), color=(0.28, 0.16, 0.10))
hp.add_box("DoorJambR", size=(0.10, 0.26, 2.25), location=(1.14, 0.65, 1.575), color=(0.28, 0.16, 0.10))

# Left door leaf swung outward/left (leaving wide clear sightline into the desk)
hp.add_box("DoorFrameL_StileOuter", size=(0.08, 0.06, 2.15), location=(-1.04, 0.56, 1.53), color=(0.26, 0.14, 0.08))
hp.add_box("DoorFrameL_Kick", size=(0.40, 0.06, 0.52), location=(-1.10, 0.92, 0.71), rotation_deg=(0.0, 0.0, -55.0), color=(0.26, 0.14, 0.08))

# Right door leaf standing ajar on the right side (framing interior depth cleanly)
hp.add_box("DoorFrameR_StileIn", size=(0.08, 0.06, 2.15), location=(0.68, 0.66, 1.53), color=(0.26, 0.14, 0.08))
hp.add_box("DoorFrameR_Kick", size=(0.50, 0.06, 0.58), location=(0.93, 0.66, 0.74), color=(0.26, 0.14, 0.08))
hp.add_box("DoorFrameR_MidRail", size=(0.50, 0.06, 0.08), location=(0.93, 0.66, 1.62), color=(0.26, 0.14, 0.08))
hp.add_box("DoorFrameR_Handle", size=(0.03, 0.10, 0.18), location=(0.72, 0.58, 1.48), color=(0.65, 0.65, 0.68), metallic=0.8)

# Interior duty room shell (floor z=0.45, matching police_duty_room.png)
hp.add_box("RoomFloor", size=(5.20, 4.40, 0.10), location=(0.0, 2.85, 0.40), color=(0.34, 0.31, 0.27))
hp.add_box("RoomBackWall", size=(5.20, 0.20, 3.30), location=(0.0, 4.95, 2.10), color=(0.42, 0.48, 0.40))
hp.add_box("RoomWallL", size=(0.20, 4.40, 3.30), location=(-2.50, 2.85, 2.10), color=(0.42, 0.48, 0.40))
hp.add_box("RoomWallR", size=(0.20, 4.40, 3.30), location=(2.50, 2.85, 2.10), color=(0.42, 0.48, 0.40))
hp.add_box("RoomCeiling", size=(5.20, 4.40, 0.16), location=(0.0, 2.85, 3.55), color=(0.55, 0.53, 0.48))

# Framed "為人民服務" plaque reference block on interior left-back wall
hp.add_box("WallPlaque", size=(0.95, 0.06, 0.42), location=(-0.38, 4.82, 2.28), color=(0.86, 0.82, 0.72))

# Duty-room wooden office desk set back inside room (shifted slightly right so Gugugaga never blocks Officer Zhang!)
desk_z = 0.45 + 0.76
hp.add_box("DutyDesk", size=(1.42, 0.76, 0.76), location=(0.14, 2.85, 0.45 + 0.38), color=(0.36, 0.22, 0.13))

# Desktop props matching shot_09 (lamp left, noodle bowl center, red thermos right)
hp.add_cylinder("BankerLampShade", radius=0.14, depth=0.12, location=(-0.38, 2.75, desk_z + 0.32), color=(0.12, 0.72, 0.36), emission_strength=2.4)
hp.add_cylinder("BankerLampStem", radius=0.025, depth=0.28, location=(-0.38, 2.75, desk_z + 0.14), color=(0.75, 0.62, 0.32), metallic=0.7)
hp.add_box("LandlinePhone", size=(0.20, 0.18, 0.11), location=(-0.26, 2.60, desk_z + 0.055), color=(0.10, 0.10, 0.12))
hp.add_cylinder("NoodleBowl", radius=0.11, depth=0.15, location=(0.18, 2.66, desk_z + 0.075), color=(0.82, 0.16, 0.12))
hp.add_cylinder("RedThermos", radius=0.068, depth=0.33, location=(0.62, 2.62, desk_z + 0.165), color=(0.76, 0.12, 0.14))

# Slatted wooden bench along right interior wall (adds depth separation)
hp.add_box("BenchSeat", size=(0.52, 1.55, 0.44), location=(1.88, 2.75, 0.45 + 0.22), color=(0.38, 0.23, 0.13))
hp.add_box("BenchBack", size=(0.08, 1.55, 0.50), location=(2.11, 2.75, 0.45 + 0.68), color=(0.35, 0.21, 0.12))

# Officer Zhang proxy seated behind desk facing doorway (-Y), torso & head clearly above desk_z=1.21
zhang = hp.add_character_proxy("OfficerZhang", location=(0.18, 3.38, 0.24), yaw_deg=180.0, height=1.76, color=(0.38, 0.62, 0.88))
hp.keyframe(zhang, t=0.0, location=(0.18, 3.38, 0.24), rotation_deg=(0.0, 0.0, 180.0))
hp.keyframe(zhang, t=0.62, location=(0.18, 3.38, 0.24), rotation_deg=(0.0, 0.0, 180.0))
hp.keyframe(zhang, t=0.80, location=(0.18, 3.38, 0.24), rotation_deg=(0.0, 0.0, 205.0))
hp.keyframe(zhang, t=1.0, location=(0.18, 3.38, 0.24), rotation_deg=(0.0, 0.0, 205.0))

# Toddler Gugugaga proxy (height=0.96m) clearly framed on LEFT side, never occluding Officer Zhang!
gugu = hp.add_character_proxy("Gugugaga", location=(-1.12, -1.12, 0.0), yaw_deg=-90.0, height=0.96, color=(0.92, 0.24, 0.20))
hp.keyframe(gugu, t=0.0, location=(-1.12, -1.12, 0.0), rotation_deg=(0.0, 0.0, -90.0))
hp.keyframe(gugu, t=0.28, location=(-0.78, -1.04, 0.0), rotation_deg=(0.0, 0.0, -40.0))
hp.keyframe(gugu, t=0.40, location=(-0.78, -1.04, 0.0), rotation_deg=(0.0, 0.0, -35.0))
hp.keyframe(gugu, t=0.56, location=(-0.86, 0.16, 0.45), rotation_deg=(0.0, 0.0, -42.0))
hp.keyframe(gugu, t=1.0, location=(-0.86, 0.16, 0.45), rotation_deg=(0.0, 0.0, -42.0))

# Cool twilight exterior + warm tungsten interior lighting for shaded preview legibility
hp.setup_three_point_lighting(target=(-0.15, 1.50, 1.25), key_energy=950.0)
warm_data = bpy.data.lights.new(name="DutyRoomWarmLamp", type="POINT")
warm_data.energy = 260.0
warm_data.color = (1.0, 0.72, 0.36)
warm_obj = bpy.data.objects.new(name="DutyRoomWarmLamp", object_data=warm_data)
bpy.context.collection.objects.link(warm_obj)
warm_obj.location = (0.10, 2.35, 2.45)

# Low toddler-height 30mm exterior-looking-in diagonal camera separating Gugugaga (left) & Zhang (right-center)
hp.animate_camera(
    keyframes=[
        {"t": 0.0, "location": (-1.10, -2.95, 1.24), "lens_mm": 30.0},
        {"t": 0.55, "location": (-1.04, -2.72, 1.22), "lens_mm": 30.0},
        {"t": 1.0, "location": (-0.98, -2.55, 1.20), "lens_mm": 30.0},
    ],
    look_at=(-0.10, 1.75, 1.28),
)
