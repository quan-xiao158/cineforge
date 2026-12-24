"""Shot 03 (8.00s -> 192f, g=348..539): Continuous one-shot wipe between R1/R2 rising up to altar candles."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import camera_oner as co
import coronation_world as cw

cw.build_coronation_world()
co.build_oner_camera("shot_03")
