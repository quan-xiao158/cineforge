#!/usr/bin/env python3
"""Zero-dependency Gemini 3.8 TTS Voice Design tool for CineForge.

Creates a persistent custom voice persona via POST /v1beta/voices and synthesizes
a studio-dry WAV vocal sample via POST /v1beta/interactions, saving the result
and metadata under library/voices/<slug>/.
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import re
import sys
import urllib.error
import urllib.request
import wave
from pathlib import Path
from typing import Any

API_BASE = "https://generativelanguage.googleapis.com/v1beta"
DEFAULT_MODEL = "gemini-3.8-flash-tts"
DEFAULT_SAMPLE_NAME = "rap_dry"
REPO_ROOT = Path(__file__).resolve().parents[2]
VOICES_ROOT = Path(__file__).resolve().parent


def load_gemini_api_key(env_path: Path = REPO_ROOT / ".env") -> str:
    """Load GEMINI_API_KEY from environment or repo root .env file."""
    key = os.environ.get("GEMINI_API_KEY", "").strip()
    if key:
        return key
    if not env_path.is_file():
        raise RuntimeError(f"GEMINI_API_KEY not set and {env_path} not found")
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        name, value = line.split("=", 1)
        if name.strip() != "GEMINI_API_KEY":
            continue
        val = value.strip()
        if len(val) >= 2 and val[0] == val[-1] and val[0] in ("'", '"'):
            val = val[1:-1]
        if val:
            return val
    raise RuntimeError(f"GEMINI_API_KEY not found in environment or {env_path}")


def _api_request(
    method: str,
    url: str,
    api_key: str,
    payload: dict[str, Any] | None = None,
    timeout: int = 120,
) -> dict[str, Any]:
    headers = {"x-goog-api-key": api_key}
    data: bytes | None = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = resp.read().decode("utf-8")
            return json.loads(body) if body.strip() else {}
    except urllib.error.HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="replace")
        raise ApiError(exc.code, url, err_body) from exc


class ApiError(RuntimeError):
    def __init__(self, status: int, url: str, body: str) -> None:
        super().__init__(f"HTTP {status} from {url}: {body}")
        self.status = status
        self.url = url
        self.body = body


def create_designed_voice(
    api_key: str,
    display_name: str,
    gender: str,
    language_code: str,
    persona_prompt: str,
    model: str = DEFAULT_MODEL,
) -> tuple[str, bytes | None, str, dict[str, Any]]:
    """Create a stored custom prompted voice. Retries once with cmn-CN on language_code error."""
    def _build_payload(lang: str) -> dict[str, Any]:
        return {
            "store": True,
            "voice": {
                "model": model,
                "type": "prompted",
                "display_name": display_name,
                "gender": gender,
                "language_code": lang,
                "prompted": {"input": persona_prompt},
            },
        }

    url = f"{API_BASE}/voices"
    used_lang = language_code
    try:
        resp = _api_request("POST", url, api_key, _build_payload(used_lang))
    except ApiError as exc:
        if (
            exc.status == 400
            and used_lang == "zh-CN"
            and "language" in exc.body.lower()
        ):
            print("language_code 'zh-CN' rejected by API; retrying once with 'cmn-CN'...", file=sys.stderr)
            used_lang = "cmn-CN"
            resp = _api_request("POST", url, api_key, _build_payload(used_lang))
        else:
            raise

    voice_id = resp.get("id") or ""
    if not voice_id:
        raise RuntimeError(f"voices.create response missing 'id': {json.dumps(resp, ensure_ascii=False)[:600]}")

    sample_bytes: bytes | None = None
    sample_audio = resp.get("sample_audio")
    if isinstance(sample_audio, dict) and sample_audio.get("data"):
        sample_bytes = base64.b64decode(sample_audio["data"])

    return voice_id, sample_bytes, used_lang, resp


def delete_voice(api_key: str, voice_id: str) -> None:
    """Delete a stored custom voice from the Gemini API project."""
    _api_request("DELETE", f"{API_BASE}/voices/{voice_id}", api_key)


def _extract_audio_from_interaction(resp: dict[str, Any]) -> tuple[bytes, str]:
    """Robustly extract (audio_bytes, mime_type) from an interactions response."""
    out_audio = resp.get("output_audio")
    if isinstance(out_audio, dict) and out_audio.get("data"):
        return base64.b64decode(out_audio["data"]), str(out_audio.get("mime_type") or "audio/wav")

    for container_key in ("outputs", "steps"):
        items = resp.get(container_key)
        if not isinstance(items, list):
            continue
        found: list[tuple[bytes, str]] = []
        for item in items:
            if not isinstance(item, dict):
                continue
            item_type = str(item.get("type") or "")
            item_mime = str(item.get("mime_type") or "")
            if (item_type == "audio" or item_mime.startswith("audio/")) and item.get("data"):
                found.append((base64.b64decode(item["data"]), item_mime or "audio/wav"))
            if container_key == "steps" and item_type != "model_output":
                continue
            content = item.get("content")
            if isinstance(content, list):
                for part in content:
                    if not isinstance(part, dict):
                        continue
                    part_type = str(part.get("type") or "")
                    part_mime = str(part.get("mime_type") or "")
                    if (part_type == "audio" or part_mime.startswith("audio/")) and part.get("data"):
                        found.append((base64.b64decode(part["data"]), part_mime or "audio/wav"))
        if found:
            return found[-1]

    keys = sorted(resp.keys())
    snippet = json.dumps(resp, ensure_ascii=False)[:800]
    raise RuntimeError(f"Could not find audio payload in interactions response (keys={keys}): {snippet}")


def synthesize_dry_vocal(
    api_key: str,
    voice_id: str,
    text: str,
    style: str,
    model: str = DEFAULT_MODEL,
) -> tuple[bytes, str, dict[str, Any]]:
    """Synthesize dry vocal audio via POST /v1beta/interactions."""
    content_item: dict[str, Any] = {"type": "text", "text": text}
    if style.strip():
        content_item["annotations"] = [{"type": "speech_metadata", "style": style}]

    payload: dict[str, Any] = {
        "model": model,
        "input": [{"type": "user_input", "content": [content_item]}],
        "response_format": {"type": "audio"},
        "generation_config": {"speech_config": [{"voice": voice_id}]},
    }
    resp = _api_request("POST", f"{API_BASE}/interactions", api_key, payload, timeout=180)
    audio_bytes, mime_type = _extract_audio_from_interaction(resp)
    return audio_bytes, mime_type, resp


def _parse_pcm_sample_rate(mime_type: str, default: int = 24000) -> int:
    match = re.search(r"rate=(\d+)", mime_type, re.IGNORECASE)
    return int(match.group(1)) if match else default


def write_wav_bytes(out_path: Path, audio_bytes: bytes, mime_type: str) -> tuple[int, float]:
    """Write RIFF WAV directly or wrap raw L16 PCM into a mono 16-bit WAV. Returns (sample_rate, duration_sec)."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    if audio_bytes.startswith(b"RIFF"):
        out_path.write_bytes(audio_bytes)
    elif "l16" in mime_type.lower() or "pcm" in mime_type.lower():
        sample_rate = _parse_pcm_sample_rate(mime_type, default=24000)
        with wave.open(str(out_path), "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(sample_rate)
            wf.writeframes(audio_bytes)
    else:
        raise RuntimeError(f"Unsupported non-WAV audio mime_type={mime_type!r} (first 8 bytes={audio_bytes[:8]!r})")

    with wave.open(str(out_path), "rb") as wf:
        sr = wf.getframerate()
        frames = wf.getnframes()
        duration = round(frames / sr, 3) if sr > 0 else 0.0
    return sr, duration


def update_voice_manifest(
    voice_dir: Path,
    *,
    slug: str,
    name: str,
    description: str,
    sample_key: str,
    sample_rel_path: str,
    ref_text: str,
    gemini_voice_id: str,
    model: str,
    gender: str,
    language_code: str,
    persona_prompt: str,
    style_prompt: str,
    sample_rate: int,
    duration_sec: float,
    preview_rel_path: str | None = None,
) -> Path:
    manifest_path = voice_dir / "voice.json"
    manifest: dict[str, Any] = {
        "voice_id": slug,
        "name": name,
        "description": description,
        "default_emotion": sample_key,
        "gemini_voice_id": gemini_voice_id,
        "model": model,
        "gender": gender,
        "language_code": language_code,
        "persona_prompt": persona_prompt,
        "style_prompt": style_prompt,
        "sample_rate": sample_rate,
        "duration_sec": duration_sec,
        "samples": {},
    }
    if preview_rel_path:
        manifest["preview_audio"] = preview_rel_path
    manifest["samples"][sample_key] = {
        "audio": sample_rel_path,
        "ref_text": ref_text,
        "language": "zh",
        "notes": description,
    }
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return manifest_path


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Create a Gemini 3.8 TTS designed voice and dry WAV sample.")
    parser.add_argument("--slug", required=True, help="Directory slug under library/voices/")
    parser.add_argument("--name", required=True, help="Display name in Chinese/English for voice.json")
    parser.add_argument("--display-name", required=True, help="Gemini Voices API display_name")
    parser.add_argument("--description", default="", help="Human-readable voice description")
    parser.add_argument("--gender", default="male", choices=["male", "female", "neutral"])
    parser.add_argument("--language-code", default="zh-CN")
    parser.add_argument("--persona-prompt", required=True, help="Immutable vocal identity description")
    parser.add_argument("--style-prompt", default="", help="Situational delivery/cadence style")
    parser.add_argument("--text", required=True, help="Verbatim Mandarin text to synthesize")
    parser.add_argument("--model", default=DEFAULT_MODEL)
    parser.add_argument("--sample-name", default=DEFAULT_SAMPLE_NAME, help="Base name under samples/<name>.wav")
    parser.add_argument("--reuse-voice-id", default="", help="Reuse an existing Gemini voice_id instead of creating a new one")
    parser.add_argument("--save-preview", action="store_true", help="Also save voices.create sample_audio as samples/preview.wav")
    parser.add_argument("--delete-voice-id", default="", help="Delete an existing Gemini voice_id and exit")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    api_key = load_gemini_api_key()

    if args.delete_voice_id:
        delete_voice(api_key, args.delete_voice_id)
        print(json.dumps({"deleted_voice_id": args.delete_voice_id}, ensure_ascii=False))
        return 0

    voice_dir = VOICES_ROOT / args.slug
    samples_dir = voice_dir / "samples"
    samples_dir.mkdir(parents=True, exist_ok=True)

    used_lang = args.language_code
    preview_rel: str | None = None
    if args.reuse_voice_id:
        voice_id = args.reuse_voice_id
    else:
        voice_id, sample_bytes, used_lang, _ = create_designed_voice(
            api_key=api_key,
            display_name=args.display_name,
            gender=args.gender,
            language_code=args.language_code,
            persona_prompt=args.persona_prompt,
            model=args.model,
        )
        if args.save_preview and sample_bytes:
            preview_path = samples_dir / "preview.wav"
            write_wav_bytes(preview_path, sample_bytes, "audio/wav")
            preview_rel = "samples/preview.wav"

    audio_bytes, mime_type, _ = synthesize_dry_vocal(
        api_key=api_key,
        voice_id=voice_id,
        text=args.text,
        style=args.style_prompt,
        model=args.model,
    )
    out_wav = samples_dir / f"{args.sample_name}.wav"
    sample_rate, duration_sec = write_wav_bytes(out_wav, audio_bytes, mime_type)

    description = args.description or args.name
    manifest_path = update_voice_manifest(
        voice_dir,
        slug=args.slug,
        name=args.name,
        description=description,
        sample_key=args.sample_name,
        sample_rel_path=f"samples/{args.sample_name}.wav",
        ref_text=args.text,
        gemini_voice_id=voice_id,
        model=args.model,
        gender=args.gender,
        language_code=used_lang,
        persona_prompt=args.persona_prompt,
        style_prompt=args.style_prompt,
        sample_rate=sample_rate,
        duration_sec=duration_sec,
        preview_rel_path=preview_rel,
    )

    result = {
        "slug": args.slug,
        "name": args.name,
        "gemini_voice_id": voice_id,
        "language_code": used_lang,
        "mime_type": mime_type,
        "sample_rate": sample_rate,
        "duration_sec": duration_sec,
        "size_bytes": out_wav.stat().st_size,
        "wav_path": str(out_wav),
        "manifest_path": str(manifest_path),
    }
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except ApiError as exc:
        print(f"API ERROR: {exc}", file=sys.stderr)
        raise SystemExit(1)
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise SystemExit(1)
