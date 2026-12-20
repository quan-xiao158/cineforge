"""Blender 5.2.1 3D spatial previs for gugugaga_beef_noodles shot_29 (merged 29+30+31 long take).

Continuity-verified framing & depth separation:
- Enclosed 1998 evening living room shell (Y < 0.0) matching home_living_door.png.
- Open dark-green doorway (X in [0.00, 1.10], hinged right swung outward into corridor) opening
  onto an enclosed 1990s evening warm-lamp apartment hallway (Y in [0.0, 7.2]) matching shot_26/27.
- Beat 1 (t=0.00..0.40): ALL 4 STANDING cleanly separated left-to-right — Gugugaga left by sofa
  EMPTY-HANDED (no teleported noodle bowl before cartons are opened!), Mom center-left explaining
  toward Officer Zhang, Dad center with slim brown feather duster tuft tucked cleanly behind his
  lower back, two stacked sealed crimson cartons on floor tiles inside right door jamb, Officer Zhang
  at the doorway threshold.
- Beat 2 (t=0.40..0.68): Officer Zhang turns outward (+Y) and walks down the evening hallway while
  camera smoothly pushes in & pans slightly right past Mom/Dad; empty-handed Gugugaga trots cleanly
  to the left doorway threshold facing down the corridor (never at camera!).
- Beat 3 (t=0.68..1.00): Deep-focus threshold framing showing Gugugaga's FULL body (head to
  sneakers, empty hands free to wave!) in foreground-left third waving toward Officer Zhang
  mid-corridor on right-center, who glances back with an answering wave.
"""

import bpy
import h3previs as hp

scene = hp.reset_scene(bg_color=(0.05, 0.04, 0.04))

# Continuous floor plane (z = 0.0)
hp.add_ground(size=24.0, z=0.0, color=(0.30, 0.22, 0.18))

# Living room shell (Y < 0.0)
hp.add_box("LivingWallLeft", size=(0.18, 5.20, 3.20), location=(-3.05, -2.60, 1.60), color=(0.64, 0.64, 0.56))
hp.add_box("LivingWallBackLeft", size=(3.10, 0.18, 3.20), location=(-1.55, 0.0, 1.60), color=(0.62, 0.64, 0.56))
hp.add_box("LivingWallBackRight", size=(3.20, 0.18, 3.20), location=(2.70, 0.0, 1.60), color=(0.62, 0.64, 0.56))
hp.add_box("DoorHeader", size=(1.10, 0.18, 1.12), location=(0.55, 0.0, 2.64), color=(0.62, 0.64, 0.56))
hp.add_box("LivingCeiling", size=(7.20, 5.20, 0.14), location=(0.40, -2.60, 3.20), color=(0.58, 0.55, 0.48))

# Wainscoting accent inside back wall
hp.add_box("WainscotLeft", size=(3.02, 0.05, 1.05), location=(-1.52, -0.10, 0.525), color=(0.40, 0.50, 0.40))
hp.add_box("WainscotRight", size=(3.10, 0.05, 1.05), location=(2.68, -0.10, 0.525), color=(0.40, 0.50, 0.40))

# Door jambs & open dark-green door leaf swung outward (+Y) on right jamb
hp.add_box("DoorJambL", size=(0.08, 0.22, 2.08), location=(0.0, 0.0, 1.04), color=(0.24, 0.36, 0.28))
hp.add_box("DoorJambR", size=(0.08, 0.22, 2.08), location=(1.10, 0.0, 1.04), color=(0.24, 0.36, 0.28))
hp.add_box(
    "OpenDoorLeaf",
    size=(0.06, 0.96, 2.02),
    location=(1.06, 0.48, 1.01),
    rotation_deg=(0.0, 0.0, -14.0),
    color=(0.18, 0.33, 0.24),
)

# Living room furniture matching home_living_door.png
hp.add_box("SofaBase", size=(1.55, 0.72, 0.42), location=(-2.12, -0.78, 0.21), color=(0.46, 0.38, 0.30))
hp.add_box("SofaBack", size=(1.55, 0.20, 0.52), location=(-2.12, -0.42, 0.62), color=(0.52, 0.43, 0.34))
hp.add_box("CoffeeTable", size=(0.95, 0.54, 0.42), location=(-2.04, -1.78, 0.21), color=(0.30, 0.22, 0.16))
hp.add_box("ShoeRack", size=(0.64, 0.28, 0.48), location=(-0.55, -0.26, 0.24), color=(0.34, 0.24, 0.16))

# Overhead warm pendant lamp reference
hp.add_cylinder("PendantShade", radius=0.22, depth=0.14, location=(-1.05, -1.55, 2.55), color=(1.0, 0.75, 0.35), emission_strength=2.2)

# Two stacked sealed crimson "红烧牛肉面" cartons resting flat right inside the right door jamb
hp.add_box("CartonBottom", size=(0.38, 0.28, 0.26), location=(0.86, -0.58, 0.13), color=(0.76, 0.18, 0.14))
hp.add_box("CartonTop", size=(0.38, 0.28, 0.26), location=(0.86, -0.58, 0.39), color=(0.82, 0.22, 0.16))

# Evening warm-lamp apartment hallway shell (Y in [0.0, 7.2], X in [-0.45, +1.55]) matching shot_26 & shot_27
hp.add_box("CorridorWallL", size=(0.16, 7.20, 2.90), location=(-0.52, 3.60, 1.45), color=(0.54, 0.52, 0.46))
hp.add_box("CorridorWallR", size=(0.16, 7.20, 2.90), location=(1.60, 3.60, 1.45), color=(0.54, 0.52, 0.46))
hp.add_box("CorridorCeiling", size=(2.28, 7.20, 0.16), location=(0.54, 3.60, 2.90), color=(0.50, 0.48, 0.42))
hp.add_box("CorridorWainscotL", size=(0.05, 7.20, 1.02), location=(-0.42, 3.60, 0.51), color=(0.36, 0.44, 0.36))
hp.add_box("CorridorWainscotR", size=(0.05, 7.20, 1.02), location=(1.50, 3.60, 0.51), color=(0.36, 0.44, 0.36))
for dy in (2.2, 4.6):
    hp.add_box(f"NeighborFrameL_{dy}", size=(0.06, 0.90, 2.04), location=(-0.41, dy, 1.02), color=(0.22, 0.32, 0.24))
    hp.add_box(f"NeighborFrameR_{dy}", size=(0.06, 0.90, 2.04), location=(1.49, dy, 1.02), color=(0.22, 0.32, 0.24))
    hp.add_cylinder(f"HallCeilingLamp_{dy}", radius=0.14, depth=0.08, location=(0.54, dy, 2.78), color=(1.0, 0.74, 0.36), emission_strength=2.0)

# Evening hallway far wall with dark night stairwell window (matching shot_27 background)
hp.add_box("CorridorEndSill", size=(2.28, 0.16, 1.10), location=(0.54, 7.20, 0.55), color=(0.46, 0.44, 0.38))
hp.add_box("CorridorEndHeader", size=(2.28, 0.16, 0.65), location=(0.54, 7.20, 2.58), color=(0.46, 0.44, 0.38))
hp.add_box("CorridorNightWindow", size=(1.50, 0.10, 1.15), location=(0.54, 7.24, 1.68), color=(0.10, 0.14, 0.22))

# --- Characters (ALL STANDING throughout!) ---

# 1. Gugugaga (height=0.96m, EMPTY-HANDED!): left by sofa -> steps right to doorway threshold to wave goodbye
gugu = hp.add_character_proxy("Gugugaga", location=(-1.48, -1.28, 0.0), yaw_deg=-70.0, height=0.96, color=(0.92, 0.24, 0.20))
hp.keyframe(gugu, t=0.0, location=(-1.48, -1.28, 0.0), rotation_deg=(0.0, 0.0, -70.0))
hp.keyframe(gugu, t=0.40, location=(-1.48, -1.28, 0.0), rotation_deg=(0.0, 0.0, -70.0))
hp.keyframe(gugu, t=0.66, location=(0.08, 0.22, 0.0), rotation_deg=(0.0, 0.0, -18.0))
hp.keyframe(gugu, t=1.0, location=(0.08, 0.22, 0.0), rotation_deg=(0.0, 0.0, -14.0))

# 2. Mom (height=1.64m): stands left of Dad cleanly separated
mom = hp.add_character_proxy("Mom", location=(-1.16, -0.92, 0.0), yaw_deg=-56.0, height=1.64, color=(0.45, 0.58, 0.78))
hp.keyframe(mom, t=0.0, location=(-1.16, -0.92, 0.0), rotation_deg=(0.0, 0.0, -56.0))
hp.keyframe(mom, t=0.45, location=(-1.16, -0.92, 0.0), rotation_deg=(0.0, 0.0, -52.0))
hp.keyframe(mom, t=1.0, location=(-1.12, -0.90, 0.0), rotation_deg=(0.0, 0.0, -28.0))

# 3. Dad (height=1.76m): stands center-left facing Zhang; slim brown feather tuft tucked cleanly BEHIND waist
dad = hp.add_character_proxy("Dad", location=(-0.64, -0.98, 0.0), yaw_deg=-48.0, height=1.76, color=(0.24, 0.26, 0.28))
hp.keyframe(dad, t=0.0, location=(-0.64, -0.98, 0.0), rotation_deg=(0.0, 0.0, -48.0))
hp.keyframe(dad, t=0.45, location=(-0.64, -0.98, 0.0), rotation_deg=(0.0, 0.0, -44.0))
hp.keyframe(dad, t=1.0, location=(-0.68, -0.92, 0.0), rotation_deg=(0.0, 0.0, -22.0))

# Compact feather tuft poking ~15cm behind Dad's waist
duster = hp.add_box(
    "FeatherDuster",
    size=(0.20, 0.06, 0.08),
    location=(-0.80, -1.10, 0.88),
    rotation_deg=(0.0, -14.0, 38.0),
    color=(0.48, 0.26, 0.12),
)
hp.keyframe(duster, t=0.0, location=(-0.80, -1.10, 0.88), rotation_deg=(0.0, -14.0, 38.0))
hp.keyframe(duster, t=0.45, location=(-0.80, -1.10, 0.88), rotation_deg=(0.0, -14.0, 38.0))
hp.keyframe(duster, t=1.0, location=(-0.82, -1.06, 0.88), rotation_deg=(0.0, -14.0, 18.0))

# 4. Officer Zhang (height=1.78m): doorway threshold -> walks outward down evening hallway -> glances back waving
zhang = hp.add_character_proxy("OfficerZhang", location=(0.68, 0.22, 0.0), yaw_deg=155.0, height=1.78, color=(0.32, 0.60, 0.90))
hp.keyframe(zhang, t=0.0, location=(0.68, 0.22, 0.0), rotation_deg=(0.0, 0.0, 155.0))
hp.keyframe(zhang, t=0.38, location=(0.68, 0.22, 0.0), rotation_deg=(0.0, 0.0, 155.0))
hp.keyframe(zhang, t=0.48, location=(0.66, 0.62, 0.0), rotation_deg=(0.0, 0.0, 0.0))
hp.keyframe(zhang, t=0.78, location=(0.64, 3.85, 0.0), rotation_deg=(0.0, 0.0, 0.0))
hp.keyframe(zhang, t=0.90, location=(0.64, 4.35, 0.0), rotation_deg=(0.0, 0.0, 150.0))
hp.keyframe(zhang, t=1.0, location=(0.64, 4.65, 0.0), rotation_deg=(0.0, 0.0, 12.0))

# Evening warm tungsten lighting (living room + ceiling-lamp hallway)
hp.setup_three_point_lighting(target=(-0.15, -0.30, 1.20), key_energy=680.0)
living_lamp = bpy.data.lights.new(name="LivingAmberLamp", type="POINT")
living_lamp.energy = 320.0
living_lamp.color = (1.0, 0.72, 0.36)
living_obj = bpy.data.objects.new(name="LivingAmberLamp", object_data=living_lamp)
bpy.context.collection.objects.link(living_obj)
living_obj.location = (-1.05, -1.55, 2.38)

for hy in (2.2, 4.8):
    hl = bpy.data.lights.new(name=f"HallLamp_{hy}", type="POINT")
    hl.energy = 240.0
    hl.color = (1.0, 0.74, 0.38)
    ho = bpy.data.objects.new(name=f"HallLamp_{hy}", object_data=hl)
    bpy.context.collection.objects.link(ho)
    ho.location = (0.54, hy, 2.55)

# Smooth single-take camera keeping Gugugaga FULL BODY visible in threshold end frame!
hp.animate_camera(
    keyframes=[
        {"t": 0.0, "location": (-0.25, -3.95, 1.24), "lens_mm": 28.0},
        {"t": 0.38, "location": (-0.12, -3.62, 1.20), "lens_mm": 28.0},
        {"t": 0.68, "location": (0.24, -2.55, 1.00), "lens_mm": 28.0},
        {"t": 1.0, "location": (0.30, -2.42, 0.96), "lens_mm": 28.0},
    ],
    look_at=(0.30, 1.35, 0.90),
)
