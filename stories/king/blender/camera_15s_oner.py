"""Plan A single-pass 15.08s (362f @ 24fps) C2 arc-length camera spline (g = 0..361).

Keeps exact 0.000m endpoint match to camera_oner.py (g000_opening_train & g713_finale_wide)
while softening the high dome apex curvature so max_v_turn stays strictly < 3.8 deg/frame.
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import camera_oner as _base

TOTAL_UNIQUE_FRAMES = 362  # 17*21 + 5 @ 24fps = 15.0833s
MAX_GLOBAL_FRAME = TOTAL_UNIQUE_FRAMES - 1

RAMP_IN_FRAMES = 18.0
RAMP_OUT_FRAMES = 22.0
TARGET_METRIC_WEIGHT = _base.TARGET_METRIC_WEIGHT
ARC_SAMPLES = _base.ARC_SAMPLES

# Own copy of waypoints so camera_oner.py stays untouched; WP1 & WP13 are bit-exact identical
WAYPOINTS = list(_base.WAYPOINTS)
WAYPOINTS[8]  = ((2.88, -3.50, 3.30), (1.15, 1.10, 2.86), 25.0)
WAYPOINTS[9]  = ((3.42, -4.52, 4.66), (1.80, 1.42, 3.62), 21.5)
WAYPOINTS[10] = ((2.98, -5.28, 4.74), (1.20, 1.35, 3.38), 22.0)
WAYPOINTS[11] = ((2.00, -5.58, 3.66), (0.38, 1.28, 2.70), 24.5)


def _chord_knots() -> list[float]:
    u = [0.0]
    for i in range(1, len(WAYPOINTS)):
        c0, t0, _ = WAYPOINTS[i - 1]
        c1, t1, _ = WAYPOINTS[i]
        d_cam_sq = sum((c1[k] - c0[k]) ** 2 for k in range(3))
        d_tgt_sq = sum((t1[k] - t0[k]) ** 2 for k in range(3))
        u.append(u[-1] + math.sqrt(d_cam_sq + (TARGET_METRIC_WEIGHT ** 2) * d_tgt_sq))
    return u


_KNOTS = _chord_knots()
_CHANNELS = [
    [w[0][0] for w in WAYPOINTS],
    [w[0][1] for w in WAYPOINTS],
    [w[0][2] for w in WAYPOINTS],
    [w[1][0] for w in WAYPOINTS],
    [w[1][1] for w in WAYPOINTS],
    [w[1][2] for w in WAYPOINTS],
    [w[2]    for w in WAYPOINTS],
]
_SECOND_DERIVS = [_base._natural_cubic_second_derivs(_KNOTS, ch) for ch in _CHANNELS]


def _eval_raw_u(u: float) -> list[float]:
    return [_base._cubic_eval(_KNOTS, ch, ms, u) for ch, ms in zip(_CHANNELS, _SECOND_DERIVS)]


def _build_arc_table() -> tuple[list[float], list[float], float]:
    u_min, u_max = _KNOTS[0], _KNOTS[-1]
    us: list[float] = []
    ss: list[float] = []
    prev = None
    cum = 0.0
    for i in range(ARC_SAMPLES + 1):
        u = u_min + (u_max - u_min) * (i / float(ARC_SAMPLES))
        cur = _eval_raw_u(u)
        if prev is not None:
            d_cam_sq = sum((cur[k] - prev[k]) ** 2 for k in range(3))
            d_tgt_sq = sum((cur[k + 3] - prev[k + 3]) ** 2 for k in range(3))
            cum += math.sqrt(d_cam_sq + (TARGET_METRIC_WEIGHT ** 2) * d_tgt_sq)
        us.append(u)
        ss.append(cum)
        prev = cur
    return us, ss, cum


_TABLE_U, _TABLE_S, TOTAL_ARC_LENGTH = _build_arc_table()


def _arc_to_u(s: float) -> float:
    if s <= 0.0:
        return _TABLE_U[0]
    if s >= TOTAL_ARC_LENGTH:
        return _TABLE_U[-1]
    lo, hi = 0, len(_TABLE_S) - 2
    while lo < hi:
        mid = (lo + hi + 1) // 2
        if _TABLE_S[mid] <= s:
            lo = mid
        else:
            hi = mid - 1
    ds = _TABLE_S[lo + 1] - _TABLE_S[lo]
    frac = 0.0 if ds <= 0.0 else (s - _TABLE_S[lo]) / ds
    return _TABLE_U[lo] + (_TABLE_U[lo + 1] - _TABLE_U[lo]) * frac


def _global_frame_to_arc(g: float) -> float:
    """Constant ds/dg cruise across g=18..339 with smoothstep ease on ends only."""
    span = float(MAX_GLOBAL_FRAME)
    a = RAMP_IN_FRAMES
    b = RAMP_OUT_FRAMES
    gc = max(0.0, min(span, float(g)))
    total_area = 0.5 * a + (span - a - b) + 0.5 * b
    if gc < a:
        area = a * _base._smoothstep_int(gc / a)
    elif gc <= span - b:
        area = 0.5 * a + (gc - a)
    else:
        rem = span - gc
        area = total_area - b * _base._smoothstep_int(rem / b)
    return TOTAL_ARC_LENGTH * (area / total_area)


def eval_global_frame(g: float) -> tuple[tuple[float, float, float], tuple[float, float, float], float]:
    """Evaluate (cam_xyz, tgt_xyz, lens_mm) at global frame g in [0, 361]."""
    u = _arc_to_u(_global_frame_to_arc(g))
    vals = _eval_raw_u(u)
    return (vals[0], vals[1], vals[2]), (vals[3], vals[4], vals[5]), vals[6]


def build_15s_oner_camera(frame_count: int = TOTAL_UNIQUE_FRAMES):
    """Bake exact per-frame Blender camera keyframes for all 362 frames (dof disabled)."""
    import bpy

    target_empty = bpy.data.objects.new(name="H3CinemaTarget", object_data=None)
    bpy.context.collection.objects.link(target_empty)

    cam_data = bpy.data.cameras.new(name="H3Camera")
    cam_data.clip_start = 0.05
    cam_data.clip_end = 500.0
    cam_data.dof.use_dof = False
    cam_obj = bpy.data.objects.new(name="H3Camera", object_data=cam_data)
    bpy.context.collection.objects.link(cam_obj)
    bpy.context.scene.camera = cam_obj

    track = cam_obj.constraints.new(type="TRACK_TO")
    track.target = target_empty
    track.track_axis = "TRACK_NEGATIVE_Z"
    track.up_axis = "UP_Y"

    for f in range(1, frame_count + 1):
        cam_loc, tgt_loc, lens_mm = eval_global_frame(f - 1)
        cam_obj.location = cam_loc
        cam_obj.keyframe_insert(data_path="location", frame=f)
        target_empty.location = tgt_loc
        target_empty.keyframe_insert(data_path="location", frame=f)
        cam_data.lens = float(lens_mm)
        cam_data.keyframe_insert(data_path="lens", frame=f)

    cam_data.dof.use_dof = False
    return cam_obj
