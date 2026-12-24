"""Shot 02 (7.25s -> 175f, g=174..348): Continuous one-shot spiral sweep around crown & Napoleon."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import camera_oner as co
import coronation_world as cw

cw.build_coronation_world()
co.build_oner_camera("shot_02")
