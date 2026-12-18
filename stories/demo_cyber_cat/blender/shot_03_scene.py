"""Blender 5.2.1 previs scene for demo_cyber_cat shot_03 (neon rooftop landing & camera orbit)."""
import h3previs as hp

scene = hp.reset_scene(bg_color=(0.04, 0.05, 0.10))
hp.add_ground(size=60.0, z=-12.0, color=(0.06, 0.07, 0.11))

# Main rooftop slab and ledge
hp.add_box("RooftopDeck", size=(10.0, 8.0, 12.0), location=(0.0, 0.0, -6.0), color=(0.15, 0.17, 0.21))
hp.add_box("ParapetWall", size=(10.0, 0.35, 0.45), location=(0.0, -3.8, 0.22), color=(0.20, 0.22, 0.28))

# Rooftop vent + neon signage + distant skyline towers
hp.add_box("ACVent", size=(1.4, 1.1, 0.8), location=(-2.4, 1.8, 0.4), color=(0.22, 0.25, 0.30))
hp.add_box("NeonSignCyan", size=(2.8, 0.2, 1.2), location=(2.8, 3.4, 1.9), rotation_deg=(0.0, 0.0, -20.0), color=(0.0, 0.90, 1.0), emission_strength=3.0)
hp.add_box("NeonSignMagenta", size=(2.0, 0.2, 1.4), location=(-3.2, 3.6, 2.2), rotation_deg=(0.0, 0.0, 18.0), color=(1.0, 0.20, 0.65), emission_strength=2.5)
hp.add_box("TowerLeft", size=(4.5, 4.5, 18.0), location=(-8.5, 12.0, 4.0), color=(0.09, 0.11, 0.18))
hp.add_box("TowerRight", size=(5.0, 5.0, 20.0), location=(8.5, 14.0, 5.0), color=(0.08, 0.10, 0.16))

# Hero cat proxy landing from roof ledge and turning toward camera (-Y)
hero = hp.add_character_proxy("CatPilotProxy", location=(0.0, -1.6, 0.5), yaw_deg=180.0, height=1.1, color=(0.95, 0.50, 0.18))
hp.keyframe(hero, t=0.0, location=(0.0, -1.8, 0.65), rotation_deg=(0.0, 0.0, 180.0))
hp.keyframe(hero, t=0.35, location=(0.0, 0.0, 0.0), rotation_deg=(0.0, 0.0, 180.0))
hp.keyframe(hero, t=1.0, location=(0.0, 0.15, 0.0), rotation_deg=(0.0, 0.0, 170.0))

hp.setup_three_point_lighting(target=(0.0, 0.0, 0.7), key_energy=1400.0)

# Smooth orbit + pull-back camera tracking the landing hero
hp.animate_camera(
    keyframes=[
        {"t": 0.0, "location": (1.9, -3.2, 1.25), "lens_mm": 35.0},
        {"t": 0.45, "location": (0.4, -3.4, 0.95), "lens_mm": 35.0},
        {"t": 1.0, "location": (-1.5, -4.4, 1.35), "lens_mm": 32.0},
    ],
    look_at=hero,
    look_at_offset=(0.0, 0.0, 0.55),
)
