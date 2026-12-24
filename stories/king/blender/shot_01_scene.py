"""Shot 01 (7.25s -> 175f, g=0..174): Continuous one-shot opening dolly across crimson velvet train."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import camera_oner as co
import coronation_world as cw

cw.build_coronation_world()
co.build_oner_camera("shot_01")
