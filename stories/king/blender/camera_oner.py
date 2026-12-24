"""Master continuous C2 arc-length-reparameterized one-shot camera spline (g = 0..713)."""
from __future__ import annotations

import math

TOTAL_UNIQUE_FRAMES = 714  # g = 0..713 (29.75s @ 24fps)
MAX_GLOBAL_FRAME = TOTAL_UNIQUE_FRAMES - 1

# Exact 17k+5 H3-aligned segments with 1-frame boundary overlap at seams 174, 348, 539
SHOT_SLICES: dict[str, tuple[int, int]] = {
    "shot_01": (0, 175),    # g = 0..174
    "shot_02": (174, 175),  # g = 174..348
    "shot_03": (348, 192),  # g = 348..539
    "shot_04": (539, 175),  # g = 539..713
    "full":    (0, 714),    # g = 0..713 (single continuous pass)
}

# Global smoothstep velocity ramp ONLY at opening & closing (100% constant cruise across seams)
RAMP_IN_FRAMES = 36.0
RAMP_OUT_FRAMES = 42.0
TARGET_METRIC_WEIGHT = 0.35
ARC_SAMPLES = 10000

# 13 broad-arc (cam_xyz, tgt_xyz, lens_mm) control points — zero hairpin V-turns
WAYPOINTS: list[tuple[tuple[float, float, float], tuple[float, float, float], float]] = [
    ((-3.30, -1.80, 0.96), (-1.55, 0.42, 0.90), 32.0),  # 1: low train opening
    ((-2.25, -2.35, 1.24), (-0.48, 0.42, 1.56), 36.0),  # 2: gliding past train
    ((-1.25, -2.38, 1.50), (0.08,  0.45, 1.92), 39.5),  # 3: crown reveal left
    ((-0.15, -1.85, 1.66), (0.18,  0.45, 1.98), 38.0),  # 4: front center
    ((0.40,  -0.98, 1.66), (0.20,  0.45, 2.00), 34.0),  # 5: inner sanctuary curve
    ((1.22,  -0.62, 1.66), (0.16,  0.45, 2.04), 32.0),  # 6: broad right sanctuary turn
    ((2.00,  -1.08, 1.68), (0.16,  0.50, 1.92), 31.5),  # 7: entering R1/R2 wipe corridor
    ((2.16,  -2.20, 1.95), (0.35,  0.70, 2.08), 29.8),  # 8: gliding out through R1/R2
    ((2.88,  -3.50, 3.25), (1.15,  1.10, 2.85), 25.0),  # 9: soaring right crane climb
    ((3.52,  -4.42, 4.92), (1.85,  1.42, 3.70), 21.5),  # 10: high candlelit apex (7 flames)
    ((3.05,  -5.15, 5.08), (1.25,  1.35, 3.45), 22.0),  # 11: broad dome sweep over top
    ((2.05,  -5.52, 3.80), (0.40,  1.28, 2.75), 24.5),  # 12: sweeping descent leftward
    ((1.05,  -5.70, 2.30), (-0.15, 1.35, 2.38), 26.5),  # 13: monumental David wide
]


def _natural_cubic_second_derivs(xs: list[float], ys: list[float]) -> list[float]:
    """Solve C2 natural cubic spline second derivatives M via tridiagonal Thomas algorithm."""
    n = len(xs)
    if n < 3:
        return [0.0] * n
    h = [xs[i + 1] - xs[i] for i in range(n - 1)]
    size = n - 2
    a = [0.0] * size
    b = [0.0] * size
    c = [0.0] * size
    d = [0.0] * size
    for idx in range(size):
        i = idx + 1
        h0, h1 = h[i - 1], h[i]
        a[idx] = h0
        b[idx] = 2.0 * (h0 + h1)
        c[idx] = h1
        d[idx] = 6.0 * ((ys[i + 1] - ys[i]) / h1 - (ys[i] - ys[i - 1]) / h0)

    # Forward elimination
    for idx in range(1, size):
        factor = a[idx] / b[idx - 1]
        b[idx] -= factor * c[idx - 1]
        d[idx] -= factor * d[idx - 1]

    # Back substitution
    m = [0.0] * n
    m[n - 2] = d[size - 1] / b[size - 1]
    for idx in range(size - 2, -1, -1):
        m[idx + 1] = (d[idx] - c[idx] * m[idx + 2]) / b[idx]
    return m


def _cubic_eval(xs: list[float], ys: list[float], ms: list[float], x: float) -> float:
    """Evaluate C2 natural cubic spline at scalar x."""
    if x <= xs[0]:
        return ys[0]
    if x >= xs[-1]:
        return ys[-1]
    lo, hi = 0, len(xs) - 2
    while lo < hi:
        mid = (lo + hi + 1) // 2
        if xs[mid] <= x:
            lo = mid
        else:
            hi = mid - 1
    i = lo
    h = xs[i + 1] - xs[i]
    a = (xs[i + 1] - x) / h
    b = (x - xs[i]) / h
    return (
        a * ys[i]
        + b * ys[i + 1]
        + ((a * a * a - a) * ms[i] + (b * b * b - b) * ms[i + 1]) * (h * h) / 6.0
    )


def _chord_knots() -> list[float]:
    """Build chord-length knots weighted by ds = sqrt(d_cam^2 + (0.35 * d_tgt)^2)."""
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
    [w[0][0] for w in WAYPOINTS],  # cam x
    [w[0][1] for w in WAYPOINTS],  # cam y
    [w[0][2] for w in WAYPOINTS],  # cam z
    [w[1][0] for w in WAYPOINTS],  # tgt x
    [w[1][1] for w in WAYPOINTS],  # tgt y
    [w[1][2] for w in WAYPOINTS],  # tgt z
    [w[2]    for w in WAYPOINTS],  # lens mm
]
_SECOND_DERIVS = [_natural_cubic_second_derivs(_KNOTS, ch) for ch in _CHANNELS]


def _eval_raw_u(u: float) -> list[float]:
    return [_cubic_eval(_KNOTS, ch, ms, u) for ch, ms in zip(_CHANNELS, _SECOND_DERIVS)]


def _build_arc_table() -> tuple[list[float], list[float], float]:
    """Precompute dense 10,000-sample weighted arc-length lookup table (s -> u)."""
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


def _smoothstep_int(x: float) -> float:
    """Analytical integral of smoothstep(t)=3t^2-2t^3 from 0 to x in [0, 1]."""
    xc = max(0.0, min(1.0, x))
    return xc * xc * xc - 0.5 * xc * xc * xc * xc


def _global_frame_to_arc(g: float) -> float:
    """Constant ds/dg cruise across g=36..671 with smoothstep ease on ends only."""
    span = float(MAX_GLOBAL_FRAME)
    a = RAMP_IN_FRAMES
    b = RAMP_OUT_FRAMES
    gc = max(0.0, min(span, float(g)))
    total_area = 0.5 * a + (span - a - b) + 0.5 * b
    if gc < a:
        area = a * _smoothstep_int(gc / a)
    elif gc <= span - b:
        area = 0.5 * a + (gc - a)
    else:
        rem = span - gc
        area = total_area - b * _smoothstep_int(rem / b)
    return TOTAL_ARC_LENGTH * (area / total_area)


def eval_global_frame(g: float) -> tuple[tuple[float, float, float], tuple[float, float, float], float]:
    """Evaluate (cam_xyz, tgt_xyz, lens_mm) at global frame g in [0, 713]."""
    u = _arc_to_u(_global_frame_to_arc(g))
    vals = _eval_raw_u(u)
    return (vals[0], vals[1], vals[2]), (vals[3], vals[4], vals[5]), vals[6]


def build_oner_camera(shot_id: str):
    """Bake exact per-frame Blender camera keyframes for the specified shot slice or 'full'."""
    import bpy

    if shot_id not in SHOT_SLICES:
        raise ValueError(f"Unknown shot_id '{shot_id}'; expected one of {sorted(SHOT_SLICES)}")
    g_start, frame_count = SHOT_SLICES[shot_id]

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
        cam_loc, tgt_loc, lens_mm = eval_global_frame(g_start + (f - 1))
        cam_obj.location = cam_loc
        cam_obj.keyframe_insert(data_path="location", frame=f)
        target_empty.location = tgt_loc
        target_empty.keyframe_insert(data_path="location", frame=f)
        cam_data.lens = float(lens_mm)
        cam_data.keyframe_insert(data_path="lens", frame=f)

    cam_data.dof.use_dof = False
    return cam_obj
