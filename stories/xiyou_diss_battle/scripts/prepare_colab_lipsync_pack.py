"""Slice all 4 Demucs vocal stems into 28 clean 5-10s Colab InfiniteTalk lip-sync chunks
and write `colab_lipsync_manifest.json` linking each chunk to its v4 dark keyframe.
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

ROOT = Path("/Users/quanxingxiao/workspace/cineforge")
STORY_DIR = ROOT / "stories" / "xiyou_diss_battle"
STEMS_DIR = ROOT / "flow_outputs" / "music" / "xiyou_reboot_v1" / "stems"
TIMING_JSON = STORY_DIR / "full_mv_timing.json"

PACK_DIR = STORY_DIR / "colab_lipsync_pack"
CHUNKS_DIR = PACK_DIR / "audio_chunks"
MANIFEST_JSON = PACK_DIR / "colab_lipsync_manifest.json"
V4_DIR = STORY_DIR / "assets" / "v4_dark_keyframes"

# (shot_id, verse_id, line_start, line_end, image_filename, infinitetalk_prompt)
SHOT_PLAN = [
    # #1 Sun Wukong (7 chunks)
    ("WK_01", "wukong", 1, 2, "v4_04_wukong_face2face_tang.png", "Aggressive gritty underground Chinese rap battle performance, Sun Wukong leans forward rapping fiercely into the wired silver microphone inches from Tang Sanzang's face, sharp head nods on beat, dark smoky low-key cinema lighting, realistic lip-sync, subtle handheld breathing."),
    ("WK_02", "wukong", 3, 4, "v4_05_wukong_solo_closeup.png", "Intense 3/4 close-up rap battle delivery, Sun Wukong raps angrily with fierce narrowed eyes and subtle scoffing head tilts to the 156 BPM beat, holding wired silver mic below chin, gritty 35mm dark smoky concert lighting."),
    ("WK_03", "wukong", 5, 6, "v4_04_wukong_face2face_tang.png", "Face-to-face rap battle roast, Sun Wukong glares directly into Tang Sanzang's eyes spitting aggressive bitter verses into the microphone while Tang remains tense and guarded, dark smoky low-key cinema."),
    ("WK_04", "wukong", 7, 8, "v4_06_wukong_direct_lens_roar.png", "Direct-to-camera fierce rap battle close-up, Sun Wukong stares dead into the lens roaring defiant lyrics with energetic head nods and intense brow tension, shadowy ancient crowd bouncing slightly behind in dark bokeh."),
    ("WK_05", "wukong", 9, 10, "v4_04_wukong_face2face_tang.png", "Mocking sarcastic rap battle roast inches from Tang Sanzang's face, Sun Wukong smirks tauntingly delivering fast sharp lyrics while Tang stiffens awkwardly, low-key dark smoky 35mm film."),
    ("WK_06", "wukong", 11, 12, "v4_05_wukong_solo_closeup.png", "Fiery aggressive rap battle close-up, Sun Wukong spits bitter fast Chinese rap lines with gritty neck and shoulder bounce on the beat, holding wired silver mic steady below chin, dark smoky bokeh."),
    ("WK_07", "wukong", 13, 14, "v4_07_wukong_diss_bajie_shaseng.png", "Face-to-face rap battle roast, Sun Wukong leans menacingly close mocking a nervous wide-eyed Zhu Bajie nose-to-nose, fast rhythmic lip-sync and fierce brow expression, dark smoky low-key cinema."),
    ("WK_08", "wukong", 15, 16, "v4_06_wukong_direct_lens_roar.png", "Explosive hook direct-to-camera rap climax, Sun Wukong bellows fierce triumphant lyrics straight into the camera lens with strong rhythmic head bounce, shadowy ancient crowd fists pumping behind in dark smoke."),
    # #2 Zhu Bajie (7 chunks)
    ("BJ_01", "bajie", 1, 2, "v4_08_bajie_face2face_wukong.png", "Cocky street-swagger underground rap battle, boar-faced Zhu Bajie leans forward grinning tauntingly spitting fast rhythmic verses inches from Sun Wukong's irritated face, gritty dark smoky 35mm lighting."),
    ("BJ_02", "bajie", 3, 4, "v4_09_bajie_solo_closeup.png", "Energetic cheeky rap battle close-up, Zhu Bajie bobs his head to the 156 BPM beat mocking Sun Wukong with sly grinning brow lifts and crisp lip-sync, holding wired silver mic below chin, dark smoky bokeh."),
    ("BJ_03", "bajie", 5, 6, "v4_08_bajie_face2face_wukong.png", "Nose-to-nose rap battle diss, Zhu Bajie smirks arrogantly delivering teasing Chinese rap bars right in Sun Wukong's face with rhythmic shoulder groove, low-key dark smoky cinema."),
    ("BJ_04", "bajie", 7, 8, "v4_09_bajie_solo_closeup.png", "Laid-back cocky rap battle close-up, Zhu Bajie grins smugly rapping relaxed bragging lines with bouncy head nods, wired silver mic cleanly below chin, dark smoky 35mm film."),
    ("BJ_05", "bajie", 9, 10, "v4_10_bajie_face2face_tang.png", "Mischievous face-to-face rap battle roast, Zhu Bajie leans close mocking a stiff awkward Tang Sanzang nose-to-nose with expressive raised eyebrows and fast sharp lip-sync, dark smoky low-key cinema."),
    ("BJ_06", "bajie", 11, 13, "v4_10_bajie_face2face_tang.png", "Relentless teasing rap battle volley, Zhu Bajie laughs wickedly spitting rapid rhythmic bars right into Tang Sanzang's face while Tang frowns stiffly, dark smoky 35mm cinema."),
    ("BJ_07", "bajie", 14, 15, "v4_09_bajie_solo_closeup.png", "Rowdy confident hook rap battle close-up, Zhu Bajie delivers loud bragging lyrics with bouncy rhythm and energetic brow lifts, holding wired silver mic cleanly below chin, dark smoky bokeh."),
    ("BJ_08", "bajie", 16, 16, "v4_09_bajie_solo_closeup.png", "Triumphant celebratory hook climax close-up, Zhu Bajie belts closing bragging bar with booming energy and hard head bounce on beat, holding wired silver mic steady, dark smoky bokeh."),
    # #3 Tang Sanzang (8 chunks)
    ("TG_01", "tang", 1, 2, "v4_11_tang_face2face_wukong.png", "Cold dominant boss-level underground rap battle, Tang Sanzang leans forward past blurred Sun Wukong's shoulder, staring sharply while pointing and delivering icy authoritative Chinese rap bars, gritty dark smoky 35mm cinema."),
    ("TG_02", "tang", 3, 4, "v4_12_tang_solo_menacing_closeup.png", "Oppressive low-key Sima Yi style rap close-up, Tang Sanzang hunches forward staring intensely cold under harsh overhead spotlight, spitting sharp razor-edged bars with fierce controlled head nods, dark murky smoke."),
    ("TG_03", "tang", 5, 6, "v4_11_tang_face2face_wukong.png", "Menacing counter-attack rap battle over Wukong's shoulder, Tang Sanzang sneers coldly delivering piercing fast diss lyrics with intimidating pointing posture and crisp lip-sync, dark smoky low-key film."),
    ("TG_04", "tang", 7, 8, "v4_12_tang_solo_menacing_closeup.png", "Chilling authoritative rap battle close-up, Tang Sanzang stares icily past lens spitting relentless commanding bars with minimal fierce head tilts, harsh Rembrandt overhead spotlight through swirling smoke."),
    ("TG_05", "tang", 9, 10, "v4_13_tang_face2face_bajie.png", "Cold arrogant face-to-face rap roast, Tang Sanzang leans nose-to-nose mocking a startled shrinking Zhu Bajie with calm superior smirk and sharp fast Chinese lip-sync, gritty dark smoky 35mm cinema."),
    ("TG_06", "tang", 11, 13, "v4_13_tang_face2face_bajie.png", "Relentless superior rap battle roast, Tang Sanzang calmly tears into a sweating nervous Zhu Bajie inches apart with cutting rhythm and razor-sharp eye contact, low-key dark smoky bokeh."),
    ("TG_07", "tang", 14, 15, "v4_12_tang_solo_menacing_closeup.png", "Dominant authoritative rap battle climax, Tang Sanzang commands the dark underground pit delivering cold cutting bars directly past camera with icy glare, harsh overhead spotlight in smoke."),
    ("TG_08", "tang", 16, 16, "v4_12_tang_solo_menacing_closeup.png", "Ruthless finale command close-up, Tang Sanzang delivers booming final closing line directly past lens with regal cold fury, harsh overhead spotlight through swirling smoke."),
    # #4 Sha Wujing (7 chunks)
    ("SS_01", "shaseng", 1, 2, "v4_14_shaseng_solo_snap_closeup.png", "Quiet man snaps underground rap battle, Sha Wujing leans menacingly forward glaring dead-cold under harsh overhead spotlight, spitting deep gritty furious Chinese rap bars with crisp lip-sync, dark smoky bokeh."),
    ("SS_02", "shaseng", 3, 5, "v4_14_shaseng_solo_snap_closeup.png", "Raw pent-up rage rap battle close-up, Sha Wujing delivers relentless gravelly fast verses with tight jaw tension and hard rhythmic head nods on the 156 BPM beat, dark murky smoke."),
    ("SS_03", "shaseng", 6, 8, "v4_15_shaseng_face2face_tang.png", "Terrifying nose-to-nose rap battle confrontation, cold furious Sha Wujing leans menacingly over a wide-eyed terrified sweating Tang Sanzang spitting ruthless threats inches from his face, dark smoky low-key 35mm cinema."),
    ("SS_04", "shaseng", 9, 10, "v4_14_shaseng_solo_snap_closeup.png", "Bitter exhausted rage rap battle close-up, Sha Wujing vents fierce angry bars into the wired silver mic with tense furrowed brows and strong beat bounce, harsh overhead spotlight through drifting smoke."),
    ("SS_05", "shaseng", 11, 13, "v4_14_shaseng_solo_snap_closeup.png", "Relentless explosive rap battle verse, Sha Wujing raps hard and fast with raw emotional intensity and sharp head nods, dark murky brown-black bokeh background."),
    ("SS_06", "shaseng", 14, 14, "v4_16_shaseng_direct_lens_climax.png", "Breaking-the-fourth-wall rage climax close-up, Sha Wujing stares fiercely straight into the camera lens roaring defiant lyrics with raw explosive fury, shadowy ancient crowd bouncing behind in darkness."),
    ("SS_07", "shaseng", 15, 16, "v4_16_shaseng_direct_lens_climax.png", "Final explosive Cypher hook direct-to-camera, Sha Wujing bellows full-power furious closing bars straight into the lens with hard rhythmic nods and swirling smoke, dark underground crowd fists raised behind."),
]

VOCAL_FILES = {
    "wukong": STEMS_DIR / "02_wukong_vocals.wav",
    "bajie": STEMS_DIR / "03_bajie_vocals.wav",
    "tang": STEMS_DIR / "04_tang_vocals.wav",
    "shaseng": STEMS_DIR / "05_shaseng_vocals.wav",
}


def main() -> None:
    CHUNKS_DIR.mkdir(parents=True, exist_ok=True)
    (PACK_DIR / "renders").mkdir(parents=True, exist_ok=True)

    timing = json.loads(TIMING_JSON.read_text(encoding="utf-8"))
    by_id = {v["id"]: v for v in timing["verses"]}

    shots_out: list[dict] = []
    for shot_id, vid, l0, l1, img_name, prompt in SHOT_PLAN:
        verse = by_id[vid]
        offset = float(verse["master_offset_sec"])
        solo_dur = float(verse["single_duration_sec"])
        selected = [ln for ln in verse["lines"] if l0 <= int(ln["line_no"]) <= l1]
        if not selected:
            raise ValueError(f"No lines found for {shot_id} ({vid} L{l0}-L{l1})")

        s_pad = max(0.0, round(selected[0]["single_start"] - 0.10, 3))
        e_pad = min(solo_dur, round(selected[-1]["single_end"] + 0.10, 3))
        dur = round(e_pad - s_pad, 3)

        vocal_src = VOCAL_FILES[vid]
        if not vocal_src.exists():
            raise FileNotFoundError(f"Missing separated vocal stem: {vocal_src}")

        out_wav = CHUNKS_DIR / f"{shot_id}_{vid}_L{l0:02d}-{l1:02d}.wav"
        subprocess.run(
            [
                "ffmpeg", "-y", "-loglevel", "error",
                "-ss", f"{s_pad:.3f}",
                "-t", f"{dur:.3f}",
                "-i", str(vocal_src),
                "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le",
                str(out_wav),
            ],
            check=True,
        )

        shots_out.append(
            {
                "shot_id": shot_id,
                "character": vid,
                "character_name": verse["name"],
                "line_range": [l0, l1],
                "lyrics": " / ".join(ln["lyric"] for ln in selected),
                "image_path": str((V4_DIR / img_name).relative_to(ROOT)),
                "audio_path": str(out_wav.relative_to(ROOT)),
                "output_render_path": str((PACK_DIR / "renders" / f"{shot_id}.mp4").relative_to(ROOT)),
                "single_start": s_pad,
                "single_end": e_pad,
                "master_start": round(offset + s_pad, 3),
                "master_end": round(offset + e_pad, 3),
                "duration_sec": dur,
                "infinitetalk_prompt": prompt,
            }
        )
        print(f"{shot_id} ({vid} L{l0:02d}-{l1:02d}): {dur:5.2f}s | master {offset+s_pad:7.2f}–{offset+e_pad:7.2f}s | {img_name}")

    manifest = {
        "story_id": "xiyou_diss_battle",
        "version": "v4.0-dark-zhuge-style",
        "master_audio_path": timing["master_audio_path"],
        "master_duration_sec": timing["master_duration_sec"],
        "total_shots": len(shots_out),
        "total_lipsync_sec": round(sum(s["duration_sec"] for s in shots_out), 2),
        "support_stills": {
            "arena_wide": "stories/xiyou_diss_battle/assets/v4_dark_keyframes/v4_01_dark_arena_wide.png",
            "crowd_hype": "stories/xiyou_diss_battle/assets/v4_dark_keyframes/v4_02_dark_crowd_hype_3pack.png",
            "four_crew_finale": "stories/xiyou_diss_battle/assets/v4_dark_keyframes/v4_03_dark_four_crew_finale.png",
        },
        "shots": shots_out,
    }
    MANIFEST_JSON.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nSaved {MANIFEST_JSON} ({len(shots_out)} chunks, {manifest['total_lipsync_sec']:.2f}s total)")


if __name__ == "__main__":
    main()
