"""Plan A single-pass 15.08s (362f @ 24fps, g=0..361) unbroken bullet-time one-shot."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import camera_15s_oner as c15
import coronation_world as cw

cw.build_coronation_world()
c15.build_15s_oner_camera(c15.TOTAL_UNIQUE_FRAMES)
