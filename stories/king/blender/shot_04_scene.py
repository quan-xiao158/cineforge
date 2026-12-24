"""Shot 04 (7.25s -> 175f, g=539..713): Continuous one-shot crane descent past altar candles to epic wide."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import camera_oner as co
import coronation_world as cw

cw.build_coronation_world()
co.build_oner_camera("shot_04")
