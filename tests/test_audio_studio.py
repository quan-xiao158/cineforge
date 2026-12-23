"""Tests for Phase 1 Audio Studio: model resolution, voice profiles, cloning, dubbing, voice swap, audio-first H3, and subtitles."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Optional

import numpy as np
import pytest
from typer.testing import CliRunner

from h3studio.audio_studio import (
    clone_voice_line,
    dub_video_clip,
    list_voice_profiles,
    load_voice_profile,
    local_audio_model_status,
    match_rms_loudness,
    measure_rms_db,
    read_wav_float32,
    register_voice_profile,
    resolve_models_root,
    write_wav_float32,
)
from h3studio.cli import app
from h3studio.media import (
    extract_audio_wav,
    mux_audio_lossless,
    probe_audio_duration,
    probe_media,
    wrap_audio_to_ref_mp4,
)
from h3studio.models import Shot, Storyboard, effective_duration_sec
from h3studio.pipeline import dry_run_storyboard, sync_audio_durations
from h3studio.subtitles import (
    SubtitleCue,
    align_cues_with_script,
    burn_subtitles_video,
    extract_dialogue_lines_from_prompt,
    format_srt,
    generate_subtitles_for_storyboard,
    generate_subtitles_for_video,
)
from h3studio.voice_swap import (
    SpectralSpeakerEmbedder,
    cluster_speakers,
    detect_speech_segments,
    inspect_video_speakers,
    match_speaker_by_sample,
    parse_time_segments,
    stitch_converted_segments,
    swap_video_voice,
)


def _synth_harmonic_voice(freq_hz: float, dur_sec: float, sr: int = 24000, amp: float = 0.4) -> np.ndarray:
    t = np.arange(int(round(dur_sec * sr)), dtype=np.float32) / float(sr)
    # Distinct harmonic envelope per pitch simulates different vocal tract resonances
    if freq_hz < 240.0:
        sig = (
            1.0 * np.sin(2 * np.pi * freq_hz * t)
            + 0.7 * np.sin(2 * np.pi * 2 * freq_hz * t)
            + 0.4 * np.sin(2 * np.pi * 3 * freq_hz * t)
            + 0.15 * np.sin(2 * np.pi * 4 * freq_hz * t)
        )
    else:
        sig = (
            0.6 * np.sin(2 * np.pi * freq_hz * t)
            + 0.4 * np.sin(2 * np.pi * 2 * freq_hz * t)
            + 0.9 * np.sin(2 * np.pi * 3 * freq_hz * t)
            + 0.8 * np.sin(2 * np.pi * 4 * freq_hz * t)
            + 0.6 * np.sin(2 * np.pi * 5 * freq_hz * t)
        )
    sig = sig / (float(np.max(np.abs(sig))) + 1e-6) * amp
    return sig.astype(np.float32)


def _make_two_speaker_wav(path: Path, sr: int = 24000) -> Path:
    sil_05 = np.zeros(int(0.5 * sr), dtype=np.float32)
    spk_a1 = _synth_harmonic_voice(145.0, 1.0, sr=sr, amp=0.4)
    spk_b1 = _synth_harmonic_voice(370.0, 1.0, sr=sr, amp=0.4)
    spk_a2 = _synth_harmonic_voice(150.0, 1.0, sr=sr, amp=0.4)
    spk_b2 = _synth_harmonic_voice(380.0, 1.0, sr=sr, amp=0.4)
    full = np.concatenate([sil_05, spk_a1, sil_05, spk_b1, sil_05, spk_a2, sil_05, spk_b2, sil_05])
    return write_wav_float32(path, full, sr)


def _make_test_mp4(wav_path: Path, out_mp4: Path, *, width: int = 320, height: int = 240) -> Path:
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "lavfi",
            "-i",
            f"color=c=navy:s={width}x{height}:r=24",
            "-i",
            str(wav_path),
            "-map",
            "0:v:0",
            "-map",
            "1:a:0",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-shortest",
            str(out_mp4),
        ],
        check=True,
        capture_output=True,
    )
    return out_mp4


class _StubTTSEngine:
    def __init__(self, freq_hz: float = 260.0, dur_sec: float = 1.2) -> None:
        self.freq_hz = freq_hz
        self.dur_sec = dur_sec
        self.calls: list[dict[str, object]] = []

    def synthesize(
        self,
        text: str,
        ref_audio: Path,
        ref_text: str,
        output_wav: Path,
        *,
        language: str = "zh",
        speed: float = 1.0,
        seed: Optional[int] = None,
    ) -> Path:
        self.calls.append(
            {
                "text": text,
                "ref_audio": ref_audio,
                "ref_text": ref_text,
                "language": language,
                "speed": speed,
                "seed": seed,
            }
        )
        sig = _synth_harmonic_voice(self.freq_hz, self.dur_sec, sr=24000, amp=0.25)
        return write_wav_float32(output_wav, sig, 24000)


class _StubSeparator:
    def __init__(self, bg_amp: float = 0.05) -> None:
        self.bg_amp = bg_amp

    def separate(self, audio_wav: Path, out_dir: Path) -> tuple[Path, Optional[Path]]:
        out_dir.mkdir(parents=True, exist_ok=True)
        data, sr = read_wav_float32(audio_wav)
        voc = out_dir / "vocals.wav"
        bg = out_dir / "no_vocals.wav"
        write_wav_float32(voc, data, sr)
        t = np.arange(data.shape[0], dtype=np.float32) / float(sr)
        bg_wave = np.repeat((np.sin(2 * np.pi * 80.0 * t) * self.bg_amp)[:, np.newaxis], data.shape[1], axis=1)
        write_wav_float32(bg, bg_wave, sr)
        return voc, bg


class _StubVoiceConverter:
    def __init__(self, marker_freq: float = 520.0) -> None:
        self.marker_freq = marker_freq
        self.converted_count = 0

    def convert(
        self,
        source_wav: Path,
        target_voice_wav: Path,
        output_wav: Path,
        *,
        pitch_shift: str | int = "auto",
        steps: int = 25,
        cfg_rate: float = 0.7,
    ) -> Path:
        self.converted_count += 1
        src, sr = read_wav_float32(source_wav)
        dur = src.shape[0] / float(sr)
        # Emit slightly longer output to prove sample-exact trimming prevents lip-sync drift
        tone = _synth_harmonic_voice(self.marker_freq, dur + 0.08, sr=sr, amp=0.3)
        return write_wav_float32(output_wav, tone, sr)


class _StubTranscriber:
    def __init__(self, mapping: dict[str, list[SubtitleCue]] | list[SubtitleCue]) -> None:
        self.mapping = mapping

    def transcribe(self, audio_wav: Path, *, language: Optional[str] = None) -> list[SubtitleCue]:
        if isinstance(self.mapping, list):
            return list(self.mapping)
        return list(self.mapping.get(audio_wav.stem, []))


def test_local_audio_model_status_detects_qwen3_tts(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.delenv("CINEFORGE_MODELS_DIR", raising=False)
    models_root = resolve_models_root()
    status = local_audio_model_status(models_root)
    assert set(status) == {"qwen3_tts", "demucs", "seed_vc", "whisper", "speaker_embed"}
    assert status["qwen3_tts"]["available"] is True
    assert "Qwen3-TTS-12Hz-1.7B-Base-8bit" in status["qwen3_tts"]["path"]

    monkeypatch.setenv("CINEFORGE_MODELS_DIR", str(tmp_path / "custom_models"))
    assert resolve_models_root() == (tmp_path / "custom_models").resolve()


def test_voice_profile_multi_emotion_crud(tmp_path: Path) -> None:
    lib_root = tmp_path / "library"
    wav_a = write_wav_float32(tmp_path / "warm.wav", _synth_harmonic_voice(260.0, 0.8), 24000)
    wav_b = write_wav_float32(tmp_path / "sad.wav", _synth_harmonic_voice(220.0, 0.8), 24000)

    register_voice_profile(
        "guga",
        name="咕咕嘎嘎",
        audio_path=wav_a,
        emotion="warm",
        ref_text="早上六点啦",
        description="暖萌童声",
        library_root=lib_root,
    )
    register_voice_profile(
        "guga",
        name="咕咕嘎嘎",
        audio_path=wav_b,
        emotion="sad",
        ref_text="这题太难啦",
        library_root=lib_root,
    )

    profile, pdir = load_voice_profile("guga", library_root=lib_root)
    assert profile.default_emotion == "warm"
    assert sorted(profile.samples.keys()) == ["sad", "warm"]
    assert (pdir / profile.samples["warm"].audio).is_file()
    assert profile.samples["sad"].ref_text == "这题太难啦"

    items = list_voice_profiles(library_root=lib_root)
    assert len(items) == 1 and items[0][0].voice_id == "guga"


def test_media_audio_helpers_roundtrip(tmp_path: Path) -> None:
    wav = write_wav_float32(tmp_path / "src.wav", _synth_harmonic_voice(220.0, 1.5), 24000)
    dur = probe_audio_duration(wav)
    assert 1.45 <= dur <= 1.55

    wrapped = wrap_audio_to_ref_mp4(wav, tmp_path / "wrapped.mp4")
    info = probe_media(wrapped)
    assert info["has_audio"] is True
    assert 1.40 <= info["duration"] <= 1.65

    extracted = extract_audio_wav(wrapped, tmp_path / "extracted.wav", sample_rate=16000, channels=1)
    samples, sr = read_wav_float32(extracted)
    assert sr == 16000 and samples.shape[1] == 1 and samples.shape[0] > 20000

    alt_wav = write_wav_float32(tmp_path / "alt.wav", _synth_harmonic_voice(440.0, 1.5), 24000)
    muxed = mux_audio_lossless(wrapped, alt_wav, tmp_path / "muxed.mp4")
    m_info = probe_media(muxed)
    assert m_info["has_audio"] is True and m_info["width"] == 256


def test_loudness_match_clamps_and_avoids_clipping() -> None:
    quiet = _synth_harmonic_voice(200.0, 0.5, amp=0.05)
    matched = match_rms_loudness(quiet, target_rms_db=-16.0)
    assert measure_rms_db(matched) > measure_rms_db(quiet)
    assert float(np.max(np.abs(matched))) <= 0.99


def test_vad_cluster_match_and_parse_segments(tmp_path: Path) -> None:
    wav = _make_two_speaker_wav(tmp_path / "dialogue.wav")
    segs = detect_speech_segments(wav)
    assert len(segs) == 4

    embedder = SpectralSpeakerEmbedder()
    clusters = cluster_speakers(
        wav,
        segs,
        embedder=embedder,
        export_previews_dir=tmp_path / "previews",
    )
    assert len(clusters) == 2
    assert clusters[0].speaker_id == "speaker_0"
    assert clusters[1].speaker_id == "speaker_1"
    assert clusters[0].segment_count == 2
    assert clusters[1].segment_count == 2
    assert Path(str(clusters[0].preview_wav)).is_file()
    assert Path(str(clusters[1].preview_wav)).is_file()

    # Match high-pitched speaker sample -> must select speaker_1
    sample_b = write_wav_float32(tmp_path / "sample_b.wav", _synth_harmonic_voice(375.0, 0.8), 24000)
    best_id, scores = match_speaker_by_sample(clusters, wav, sample_b, embedder=embedder)
    assert best_id == "speaker_1"
    assert scores["speaker_1"] > scores["speaker_0"]

    assert parse_time_segments("5.0-6.5, 0.5-2.0") == [(0.5, 2.0), (5.0, 6.5)]
    with pytest.raises(ValueError):
        parse_time_segments("3.0-1.0")
    with pytest.raises(ValueError):
        parse_time_segments("not-a-segment")


def test_stitch_converted_segments_preserves_length_and_untouched_audio(tmp_path: Path) -> None:
    orig_wav = _make_two_speaker_wav(tmp_path / "orig.wav", sr=24000)
    orig, sr = read_wav_float32(orig_wav)

    conv_seg = write_wav_float32(
        tmp_path / "conv.wav",
        _synth_harmonic_voice(520.0, 1.3, sr=sr, amp=0.35),
        sr,
    )
    out_wav = stitch_converted_segments(
        orig_wav,
        [(2.0, 3.0, conv_seg)],
        tmp_path / "stitched.wav",
        fade_ms=30.0,
    )
    stitched, out_sr = read_wav_float32(out_wav)
    assert out_sr == sr
    assert stitched.shape == orig.shape
    # Outside [2.0, 3.0] must remain bit-for-bit identical
    assert np.allclose(stitched[: int(1.9 * sr)], orig[: int(1.9 * sr)])
    assert np.allclose(stitched[int(3.1 * sr) :], orig[int(3.1 * sr) :])
    # Inside [2.0, 3.0] must differ from original
    assert not np.allclose(stitched[int(2.2 * sr) : int(2.8 * sr)], orig[int(2.2 * sr) : int(2.8 * sr)])


def test_swap_video_voice_end_to_end_modes(tmp_path: Path) -> None:
    src_wav = _make_two_speaker_wav(tmp_path / "src.wav")
    src_mp4 = _make_test_mp4(src_wav, tmp_path / "input.mp4")
    target_voice = write_wav_float32(tmp_path / "target.wav", _synth_harmonic_voice(500.0, 1.0), 24000)
    sample_b = write_wav_float32(tmp_path / "sample_b.wav", _synth_harmonic_voice(375.0, 0.8), 24000)

    sep = _StubSeparator()
    # Mode 1: inspect then swap by speaker_1
    insp = inspect_video_speakers(src_mp4, tmp_path / "insp", separator=sep)
    assert len(insp.speakers) == 2

    conv1 = _StubVoiceConverter()
    rep1 = swap_video_voice(
        src_mp4,
        target_voice,
        tmp_path / "out_spk1.mp4",
        speaker="speaker_1",
        speakers_json=tmp_path / "insp" / "speakers.json",
        separator=sep,
        converter=conv1,
    )
    assert rep1.selected_speaker == "speaker_1"
    assert conv1.converted_count == 2
    assert probe_media(tmp_path / "out_spk1.mp4")["has_audio"] is True

    # Mode 2: match_source
    conv2 = _StubVoiceConverter()
    rep2 = swap_video_voice(
        src_mp4,
        target_voice,
        tmp_path / "out_match.mp4",
        match_source=sample_b,
        separator=sep,
        converter=conv2,
    )
    assert rep2.selected_speaker == "speaker_1"
    assert conv2.converted_count == 2

    # Mode 3: manual segments
    conv3 = _StubVoiceConverter()
    rep3 = swap_video_voice(
        src_mp4,
        target_voice,
        tmp_path / "out_manual.mp4",
        segments_spec="0.5-1.5",
        separator=sep,
        converter=conv3,
    )
    assert rep3.selected_speaker == "manual"
    assert conv3.converted_count == 1


def test_clone_voice_line_and_dub_video_clip(tmp_path: Path) -> None:
    lib_root = tmp_path / "library"
    ref_wav = write_wav_float32(tmp_path / "ref.wav", _synth_harmonic_voice(260.0, 0.8), 24000)
    register_voice_profile(
        "guga",
        name="咕咕嘎嘎",
        audio_path=ref_wav,
        emotion="happy",
        ref_text="你好呀",
        library_root=lib_root,
    )
    engine = _StubTTSEngine(dur_sec=1.1)
    cloned = clone_voice_line(
        text="今天天气真好",
        output_wav=tmp_path / "line.wav",
        voice_id="guga",
        emotion="happy",
        engine=engine,
        library_root=lib_root,
    )
    assert Path(cloned["output_wav"]).is_file()
    assert engine.calls[0]["ref_text"] == "你好呀"

    src_mp4 = _make_test_mp4(ref_wav, tmp_path / "clip.mp4")
    dub_video_clip(
        video_path=src_mp4,
        output_mp4=tmp_path / "dubbed_no_bg.mp4",
        audio_wav=tmp_path / "line.wav",
        keep_bg=False,
    )
    assert probe_media(tmp_path / "dubbed_no_bg.mp4")["has_audio"] is True

    dub_video_clip(
        video_path=src_mp4,
        output_mp4=tmp_path / "dubbed_with_bg.mp4",
        text="换一句话说",
        voice_id="guga",
        emotion="happy",
        keep_bg=True,
        engine=engine,
        separator=_StubSeparator(),
        library_root=lib_root,
    )
    assert probe_media(tmp_path / "dubbed_with_bg.mp4")["has_audio"] is True


def test_dialogue_audio_validation_sync_and_dry_run_wiring(tmp_path: Path) -> None:
    # t2va must reject dialogue_audio
    with pytest.raises(ValueError, match="dialogue_audio requires mode='ref2va'"):
        Shot(id="s1", mode="t2va", prompt="test", dialogue_audio="assets/audio/line.wav")

    story_dir = tmp_path / "story_audio"
    (story_dir / "assets" / "audio").mkdir(parents=True)
    line_wav = write_wav_float32(
        story_dir / "assets" / "audio" / "shot_01.wav",
        _synth_harmonic_voice(260.0, 4.2),
        24000,
    )
    assert line_wav.is_file()

    sb = Storyboard(
        story_id="story_audio",
        title="Audio First Test",
        shots=[
            Shot(
                id="shot_01",
                mode="ref2va",
                duration_sec=2.0,
                prompt="subject_definitions:\n<Audio 1>: reused dialogue\n\ndetailed_description:\n[Shot 1] <d>[Chinese] 你好呀。</d>",
                dialogue_audio="assets/audio/shot_01.wav",
                auto_fit_duration=False,
            )
        ],
    )
    errors, warnings = sb.validate_assets(story_dir)
    assert errors == []
    assert any("exceeds snapped shot duration" in w for w in warnings)

    sb_path = story_dir / "storyboard.json"
    sb_path.write_text(json.dumps(sb.model_dump(mode="json"), indent=2, ensure_ascii=False), encoding="utf-8")

    changes = sync_audio_durations(sb_path, pad_sec=0.4, write=True)
    assert len(changes) == 1 and changes[0]["updated"] is True
    expected_dur = round(effective_duration_sec(4.2 + 0.4, fps=24), 2)
    reloaded = json.loads(sb_path.read_text(encoding="utf-8"))
    assert reloaded["shots"][0]["duration_sec"] == expected_dur

    build_dir = dry_run_storyboard(sb_path)
    prompt_graph = json.loads((build_dir / "shot_01_prompt.json").read_text(encoding="utf-8"))
    ref_nodes = [n for n in prompt_graph.values() if n["class_type"] == "MiniMaxH3ReferenceToVideo"]
    assert len(ref_nodes) == 1
    assert "ref_video_audios.ref_video_audio_0" in ref_nodes[0]["inputs"]
    assert (build_dir / "shot_01_dialogue_ref.mp4").is_file()


def test_subtitles_align_srt_burn_and_storyboard(tmp_path: Path) -> None:
    prompt = "S1 says: <d>[Chinese] 早上六点啦。</d> Later: <d>[Chinese] 肯定能上岸！</d>"
    assert extract_dialogue_lines_from_prompt(prompt) == ["早上六点啦。", "肯定能上岸！"]

    raw_cues = [
        SubtitleCue(start_sec=0.1, end_sec=1.2, text="早上溜点拉"),
        SubtitleCue(start_sec=1.5, end_sec=2.9, text="肯定能上暗"),
    ]
    aligned = align_cues_with_script(raw_cues, ["早上六点啦。", "肯定能上岸！"])
    assert [c.text for c in aligned] == ["早上六点啦。", "肯定能上岸！"]
    srt_text = format_srt(aligned)
    assert "00:00:00,100 --> 00:00:01,200" in srt_text

    wav = write_wav_float32(tmp_path / "s.wav", _synth_harmonic_voice(260.0, 2.0), 24000)
    mp4 = _make_test_mp4(wav, tmp_path / "sub_src.mp4")
    burned = burn_subtitles_video(mp4, [aligned[0]], tmp_path / "sub_burned.mp4")
    assert probe_media(burned)["has_audio"] is True

    generate_subtitles_for_video(
        mp4,
        output_srt=tmp_path / "out.srt",
        output_json=tmp_path / "out.json",
        script_lines=["早上六点啦。", "肯定能上岸！"],
        transcriber=_StubTranscriber(raw_cues),
    )
    assert "早上六点啦。" in (tmp_path / "out.srt").read_text(encoding="utf-8")

    # Storyboard cumulative offset test
    sb_dir = tmp_path / "sb_subs"
    (sb_dir / "renders").mkdir(parents=True)
    _make_test_mp4(wav, sb_dir / "renders" / "shot_01.mp4")
    _make_test_mp4(wav, sb_dir / "renders" / "shot_02.mp4")
    sb = Storyboard(
        story_id="sb_subs",
        title="Subs",
        shots=[
            Shot(id="shot_01", mode="t2va", prompt="<d>[Chinese] 第一句。</d>"),
            Shot(id="shot_02", mode="t2va", prompt="<d>[Chinese] 第二句。</d>"),
        ],
    )
    sb_path = sb_dir / "storyboard.json"
    sb_path.write_text(json.dumps(sb.model_dump(mode="json"), indent=2, ensure_ascii=False), encoding="utf-8")
    cues = generate_subtitles_for_storyboard(
        sb_path,
        output_srt=sb_dir / "all.srt",
        transcriber=_StubTranscriber(
            {
                "shot_01": [SubtitleCue(start_sec=0.2, end_sec=1.0, text="第1句")],
                "shot_02": [SubtitleCue(start_sec=0.3, end_sec=1.1, text="第2句")],
            }
        ),
    )
    assert len(cues) == 2
    assert cues[0].shot_id == "shot_01" and cues[0].text == "第一句。"
    assert cues[1].shot_id == "shot_02" and cues[1].start_sec >= 2.2


def test_cli_audio_commands(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    runner = CliRunner()
    monkeypatch.setenv("CINEFORGE_LIBRARY_DIR", str(tmp_path / "library"))
    wav = write_wav_float32(tmp_path / "cli_ref.wav", _synth_harmonic_voice(260.0, 0.8), 24000)

    reg = runner.invoke(
        app,
        ["voice-register", "demo_voice", "--audio", str(wav), "--name", "Demo", "--emotion", "calm", "--ref-text", "测试"],
    )
    assert reg.exit_code == 0, reg.stdout

    lst = runner.invoke(app, ["voice-list"])
    assert lst.exit_code == 0, lst.stdout
    assert "demo_voice" in lst.stdout
    assert "READY" in lst.stdout

    insp = runner.invoke(
        app,
        ["inspect-speakers", str(_make_two_speaker_wav(tmp_path / "two.wav")), "--out-dir", str(tmp_path / "insp"), "--no-separate"],
    )
    assert insp.exit_code == 0, insp.stdout
    assert (tmp_path / "insp" / "speakers.json").is_file()
