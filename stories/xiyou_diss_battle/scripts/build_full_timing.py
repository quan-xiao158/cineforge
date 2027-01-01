"""Align Bajie, Tang, and Shaseng solo tracks to the locked 4-char master WAV
and generate full 64-line monotonic lyric timestamps (`full_mv_timing.json`).
"""

from __future__ import annotations

import json
import re
from pathlib import Path

import numpy as np
import soundfile as sf
from faster_whisper import WhisperModel
from scipy.signal import correlate, resample_poly

ROOT = Path("/Users/quanxingxiao/workspace/cineforge")
MUSIC_DIR = ROOT / "flow_outputs" / "music" / "xiyou_reboot_v1"
STORY_DIR = ROOT / "stories" / "xiyou_diss_battle"

MASTER_WAV = MUSIC_DIR / "西游Cypher_新说唱雾化转场_四人完整母带.wav"
WUKONG_TIMING_JSON = STORY_DIR / "wukong_timing_phase1.json"
OUT_JSON = STORY_DIR / "full_mv_timing.json"

SOLO_SPECS = [
    {
        "id": "bajie",
        "name": "猪八戒",
        "aka": "aka 天蓬元帅",
        "wav": MUSIC_DIR / "03_猪八戒_定稿单轨.wav",
        "approx_range": (52.0, 72.0),
        "lyrics": [
            "弼马温吹得挺花哨！",
            "老猪统领八万水军，你在天宫喂马铲草料！",
            "一打不过就往天上跑！",
            "搬救兵，找大佬，没神仙撑腰你连小妖都干不倒！",
            "天天拼命当卷王讨好，换来紧箍咒勒得满地叫！",
            "笑我见美女走不动道，钻铁扇肚里你倒逍遥！",
            "没工钱拼啥命，睡饱才最重要！",
            "我躺平摸鱼照样分功劳，你累死累活纯属没大脑！",
            "师父你也少装正派，进了女儿国看美女看到发呆！",
            "嘴上念经戒色戒爱，一声御弟哥哥哄得你心花开！",
            "啃干粮，喝凉水，连顿热斋饭都化不来！",
            "满山妖怪都拿你当下酒菜！",
            "沙老三更是个死脑袋，白干苦力还替老板把命卖！",
            "破西天谁爱去谁去，趁早把这破行李一拆！",
            "你们去灵山当牛马，老猪回高老庄——发大财！",
            "你们去灵山当牛马，老猪回高老庄——发！大！财！",
        ],
    },
    {
        "id": "tang",
        "name": "唐僧",
        "aka": "aka 东土圣僧",
        "wav": MUSIC_DIR / "04_唐僧_定稿单轨.wav",
        "approx_range": (108.0, 128.0),
        "lyrics": [
            "贫僧一拿麦，逆徒全跪下！",
            "还吹十万天兵都不怕，如来翻手把你一掌压！",
            "困在山底五百年啃泥巴！",
            "淋冷雨，长青苔，没我救你还在山缝爬！",
            "嘴上狂喊齐天大圣，紧箍咒一响你就满地爬！",
            "抱脑壳，撞山石，疼得你跪地磕头直喊妈！",
            "没我保释你，早被天庭杀！",
            "还想回花果山称霸，没我罩着你就是野猴渣！",
            "八戒少吹八万水军，调戏嫦娥踹你去拱猪栏！",
            "少笑贫僧动凡心，撞见女妖精你口水淌成滩！",
            "偷西瓜，抢斋饭，见了妖怪第一个喊散摊！",
            "回高老庄？屠夫一刀把你斩！",
            "沙僧，少装老实汉，脖子九颗骷髅血债还没算！",
            "你们仨全是死刑犯，狗链子攥在贫僧手里拴！",
            "敢造反把你脑仁念穿，全都老实给我——跪着干！",
            "敢造反把你脑仁念穿，全都老实给我，跪着——干！",
        ],
    },
    {
        "id": "shaseng",
        "name": "沙僧",
        "aka": "aka 卷帘大将",
        "wav": MUSIC_DIR / "05_沙僧_定稿单轨.wav",
        "approx_range": (168.0, 190.0),
        "lyrics": [
            "三个蠢货，刚把老子骂够？",
            "泼猴笑我混全勤，一句师兄骗你替老子动手！",
            "被赶走三次磕头真出丑！",
            "抢锅碗，往后溜，肥猪骂我死脑筋纯属欠揍！",
            "没我扛行李喂你，早躺妖怪案板吓发抖！",
            "撕袈裟，啃骨肉，唐僧你前九世全被我一口收！",
            "第十世细皮嫩肉，还敢拿根狗链对我吼？",
            "再敢装腔瞎念咒，当场摘下凑齐你十颗头！",
            "四个人行李我一人扛，十万八千里走断腿！",
            "劝住泼猴又去哄和尚，天天当保姆老子崩溃！",
            "瞎慈悲，信魔鬼，和尚往坑里跳还嫌我多嘴！",
            "肥猪一天喊八百遍散伙撤退！",
            "泼猴赌气往天飞，全队就我一个正常人受罪！",
            "老实人翻脸绝不奉陪，一脚把这破行李全踢飞！",
            "什么灵山封赏全是吹，老子把这取经摊——全砸碎！",
            "什么灵山封赏全是吹，老子把这取经摊——全！砸！碎！",
        ],
    },
]


def load_mono_f32(path: Path) -> tuple[np.ndarray, int]:
    data, sr = sf.read(str(path), dtype="float32", always_2d=True)
    return data.mean(axis=1), sr


def find_exact_offset(
    master_48k: np.ndarray,
    solo_48k: np.ndarray,
    sr: int,
    approx_range: tuple[float, float],
) -> tuple[float, float, dict[str, float]]:
    """Coarse 8kHz normalized cross-correlation, then 48kHz refinement."""
    # Downsample by factor of 6 -> 8kHz (or handle any sr cleanly)
    ds = 6 if sr == 48000 else max(1, sr // 8000)
    m_ds = resample_poly(master_48k, 1, ds)
    s_ds = resample_poly(solo_48k, 1, ds)
    sr_ds = sr / ds

    # Use a clean 15s slice from solo (offset 5s..20s) to avoid intro crossfade ambiguity
    probe_s0 = min(int(5.0 * sr_ds), len(s_ds) // 4)
    probe_len = min(int(15.0 * sr_ds), len(s_ds) - probe_s0)
    probe = s_ds[probe_s0 : probe_s0 + probe_len]
    probe = probe - np.mean(probe)
    probe_norm = float(np.linalg.norm(probe))

    # Expected master region for probe start
    lo = max(0, int((approx_range[0] + probe_s0 / sr_ds - 4.0) * sr_ds))
    hi = min(len(m_ds), int((approx_range[1] + (probe_s0 + probe_len) / sr_ds + 4.0) * sr_ds))
    region = m_ds[lo:hi]
    cc = correlate(region, probe, mode="valid", method="fft")
    # Local energy normalization
    win_e = np.convolve(region * region, np.ones(len(probe), dtype=np.float32), mode="valid")
    denom = np.sqrt(np.maximum(win_e, 1e-12)) * probe_norm
    ncc = cc / denom
    best_idx = int(np.argmax(ncc))
    coarse_offset = (lo + best_idx) / sr_ds - (probe_s0 / sr_ds)

    # Refine at full sr using +-0.25s window around coarse_offset
    probe48_s0 = int(10.0 * sr)
    probe48_len = min(int(10.0 * sr), len(solo_48k) - probe48_s0)
    p48 = solo_48k[probe48_s0 : probe48_s0 + probe48_len]
    p48_norm = float(np.linalg.norm(p48))

    r_lo = max(0, int((coarse_offset + 10.0 - 0.25) * sr))
    r_hi = min(len(master_48k), int((coarse_offset + 10.0 + 0.25) * sr) + probe48_len)
    reg48 = master_48k[r_lo:r_hi]
    cc48 = correlate(reg48, p48, mode="valid", method="fft")
    win48 = np.convolve(reg48 * reg48, np.ones(probe48_len, dtype=np.float32), mode="valid")
    ncc48 = cc48 / (np.sqrt(np.maximum(win48, 1e-12)) * p48_norm)
    best48 = int(np.argmax(ncc48))
    exact_offset = (r_lo + best48) / sr - 10.0
    best_corr = float(ncc48[best48])

    # Verify across 3 probes (start/mid/late) for zero drift
    probes = {}
    dur = len(solo_48k) / sr
    for label, t in [("p5s", 5.0), ("p20s", min(20.0, dur * 0.4)), ("p35s", min(35.0, dur - 12.0))]:
        if t < 0 or t + 10.0 > dur:
            continue
        ps = solo_48k[int(t * sr) : int((t + 10.0) * sr)]
        ms_start = int((exact_offset + t) * sr)
        ms = master_48k[ms_start : ms_start + len(ps)]
        if len(ms) == len(ps):
            corr = float(np.dot(ps, ms) / (np.linalg.norm(ps) * np.linalg.norm(ms) + 1e-12))
            probes[label] = round(corr, 5)

    return exact_offset, best_corr, probes


def clean_zh(s: str) -> str:
    return re.sub(r"[^\u4e00-\u9fff0-9A-Za-z]", "", s)


def align_lines_monotonic(
    lyrics: list[str],
    words: list[dict],
    solo_duration: float,
    master_offset: float,
) -> list[dict]:
    """Build character-level ASR timeline and align canonical lyrics monotonically."""
    char_times: list[tuple[str, float, float]] = []
    for w in words:
        txt = clean_zh(w["word"])
        if not txt:
            continue
        ws, we = float(w["start"]), float(w["end"])
        dt = max(0.0, we - ws) / len(txt)
        for i, ch in enumerate(txt):
            char_times.append((ch, ws + i * dt, ws + (i + 1) * dt))

    if not char_times:
        s0, s1 = 0.5, solo_duration - 1.0
        span = (s1 - s0) / len(lyrics)
        return [
            {
                "line_no": i + 1,
                "lyric": lyr,
                "single_start": round(s0 + i * span, 3),
                "single_end": round(s0 + (i + 1) * span, 3),
                "master_start": round(master_offset + s0 + i * span, 3),
                "master_end": round(master_offset + s0 + (i + 1) * span, 3),
                "duration_sec": round(span, 3),
                "asr_matched_chars": 0,
            }
            for i, lyr in enumerate(lyrics)
        ]

    # Distribute canonical lyrics characters proportionally by expected length first,
    # then refine each line boundary using local character-overlap anchor search.
    cleaned_lines = [clean_zh(x) for x in lyrics]
    total_lyr_chars = sum(len(x) for x in cleaned_lines)
    n_asr = len(char_times)

    # Global Needleman-Wunsch / monotone DP over character arrays is fast here (~250 x ~260)
    lyr_flat = "".join(cleaned_lines)
    asr_flat = "".join(c[0] for c in char_times)
    n, m = len(lyr_flat), len(asr_flat)

    # Banded DP favoring exact match (+3) and tight diagonal alignment
    dp = np.full((n + 1, m + 1), -10**9, dtype=np.int32)
    bt = np.zeros((n + 1, m + 1), dtype=np.int8)  # 1=diag, 2=up(skip lyr), 3=left(skip asr)
    dp[0, 0] = 0
    for j in range(1, m + 1):
        dp[0, j] = dp[0, j - 1] - 1
        bt[0, j] = 3
    for i in range(1, n + 1):
        dp[i, 0] = dp[i - 1, 0] - 2
        bt[i, 0] = 2

    for i in range(1, n + 1):
        li = lyr_flat[i - 1]
        for j in range(1, m + 1):
            score_diag = dp[i - 1, j - 1] + (4 if li == asr_flat[j - 1] else -1)
            score_up = dp[i - 1, j] - 2
            score_left = dp[i, j - 1] - 1
            if score_diag >= score_up and score_diag >= score_left:
                dp[i, j] = score_diag
                bt[i, j] = 1
            elif score_up >= score_left:
                dp[i, j] = score_up
                bt[i, j] = 2
            else:
                dp[i, j] = score_left
                bt[i, j] = 3

    # Backtrack mapping from lyric char index -> matched asr char index
    lyr_to_asr: list[int | None] = [None] * n
    lyr_matched = [False] * n
    i, j = n, m
    while i > 0 or j > 0:
        move = bt[i, j]
        if move == 1:
            lyr_to_asr[i - 1] = j - 1
            lyr_matched[i - 1] = lyr_flat[i - 1] == asr_flat[j - 1]
            i -= 1
            j -= 1
        elif move == 2:
            i -= 1
        else:
            j -= 1

    # Convert mapped char indices into per-line [start, end]
    out_lines: list[dict] = []
    pos = 0
    for idx, (lyr, clen) in enumerate(zip(lyrics, [len(x) for x in cleaned_lines])):
        mapped = [lyr_to_asr[k] for k in range(pos, pos + clen) if lyr_to_asr[k] is not None]
        matches = sum(1 for k in range(pos, pos + clen) if lyr_matched[k])
        if mapped:
            a0, a1 = min(mapped), max(mapped)
            s = char_times[a0][1]
            e = char_times[a1][2]
        else:
            prev_e = out_lines[-1]["single_end"] if out_lines else char_times[0][1]
            s = prev_e
            e = min(solo_duration, s + max(1.8, (total_lyr_chars / max(1, n_asr)) * clen * 0.15))
        pos += clen
        out_lines.append(
            {
                "line_no": idx + 1,
                "lyric": lyr,
                "single_start": round(s, 3),
                "single_end": round(max(e, s + 0.8), 3),
                "asr_matched_chars": matches,
                "line_chars": clen,
            }
        )

    # Enforce strictly non-overlapping monotone progression and clamp inside solo_duration
    for idx in range(len(out_lines)):
        if idx > 0 and out_lines[idx]["single_start"] < out_lines[idx - 1]["single_end"]:
            mid = round(0.5 * (out_lines[idx]["single_start"] + out_lines[idx - 1]["single_end"]), 3)
            out_lines[idx - 1]["single_end"] = max(round(out_lines[idx - 1]["single_start"] + 0.5, 3), mid)
            out_lines[idx]["single_start"] = out_lines[idx - 1]["single_end"]
        out_lines[idx]["single_end"] = min(round(solo_duration, 3), max(round(out_lines[idx]["single_start"] + 0.6, 3), out_lines[idx]["single_end"]))
        s = out_lines[idx]["single_start"]
        e = out_lines[idx]["single_end"]
        out_lines[idx]["master_start"] = round(master_offset + s, 3)
        out_lines[idx]["master_end"] = round(master_offset + e, 3)
        out_lines[idx]["duration_sec"] = round(e - s, 3)

    return out_lines


def main() -> None:
    master_48k, sr = load_mono_f32(MASTER_WAV)
    master_dur = len(master_48k) / sr
    print(f"Master loaded: {master_dur:.3f}s @ {sr}Hz")

    wk = json.loads(WUKONG_TIMING_JSON.read_text(encoding="utf-8"))
    verses: list[dict] = [
        {
            "id": "wukong",
            "name": "孙悟空",
            "aka": "aka 齐天大圣",
            "wav": str(ROOT / wk["single_track_path"]),
            "master_offset_sec": wk["master_offset_sec"],
            "offset_corr": wk["offset_verification"]["probe_15s_corr"],
            "drift_probes": wk["offset_verification"],
            "single_duration_sec": wk["offset_verification"]["single_duration_sec"],
            "lines": [
                {
                    "line_no": ln["line_no"],
                    "lyric": ln["lyric"],
                    "single_start": ln["single_start"],
                    "single_end": ln["single_end"],
                    "master_start": ln["master_start"],
                    "master_end": ln["master_end"],
                    "duration_sec": ln["duration_sec"],
                }
                for ln in wk["lines"]
            ],
        }
    ]

    model = WhisperModel("medium", device="cpu", compute_type="int8")
    for spec in SOLO_SPECS:
        solo_wav = spec["wav"]
        solo_data, s_sr = load_mono_f32(solo_wav)
        if s_sr != sr:
            solo_data = resample_poly(solo_data, sr, s_sr).astype(np.float32)
        solo_dur = len(solo_data) / sr

        offset, corr, probes = find_exact_offset(master_48k, solo_data, sr, spec["approx_range"])
        print(f"\n[{spec['id']}] dur={solo_dur:.3f}s offset={offset:.4f}s corr={corr:.5f} probes={probes}")
        if corr < 0.85:
            raise RuntimeError(f"Low cross-correlation for {spec['id']}: {corr:.5f}")

        # Resample to 16kHz float32 for faster-whisper (avoid PyAV file path bug)
        audio_16k = resample_poly(solo_data, 16000, sr).astype(np.float32)
        segments, _ = model.transcribe(
            audio_16k,
            language="zh",
            word_timestamps=True,
            vad_filter=False,
            initial_prompt=" ".join(spec["lyrics"]),
        )
        words: list[dict] = []
        raw_text = []
        for seg in segments:
            raw_text.append(seg.text)
            if seg.words:
                for w in seg.words:
                    words.append({"word": w.word, "start": w.start, "end": w.end})
        print(f"[{spec['id']}] ASR words={len(words)} raw_len={len(''.join(raw_text))}")

        lines = align_lines_monotonic(spec["lyrics"], words, solo_dur, offset)
        for ln in lines:
            print(
                f"  L{ln['line_no']:02d} {ln['master_start']:7.3f}–{ln['master_end']:7.3f} "
                f"({ln['duration_sec']:4.2f}s, match={ln.get('asr_matched_chars', 0)}/{ln.get('line_chars', 0)}) {ln['lyric']}"
            )

        verses.append(
            {
                "id": spec["id"],
                "name": spec["name"],
                "aka": spec["aka"],
                "wav": str(solo_wav),
                "master_offset_sec": round(offset, 4),
                "offset_corr": round(corr, 5),
                "drift_probes": probes,
                "single_duration_sec": round(solo_dur, 3),
                "lines": lines,
            }
        )

    result = {
        "story_id": "xiyou_diss_battle",
        "version": "v3.0-full-64lines",
        "master_audio_path": str(MASTER_WAV.relative_to(ROOT)),
        "master_duration_sec": round(master_dur, 3),
        "bpm": 156.0,
        "verses": verses,
    }
    OUT_JSON.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nSaved {OUT_JSON} ({len(verses)} verses, {sum(len(v['lines']) for v in verses)} lines)")


if __name__ == "__main__":
    main()
