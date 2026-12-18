"""Volcengine Ark (火山方舟) Seedance video & Seedream image API client."""

from __future__ import annotations

import base64
import copy
import datetime
import hashlib
import hmac
import io
import json
import os
import re
import time
import urllib.parse
from pathlib import Path
from typing import Any, Callable, Optional

import requests
from PIL import Image

from h3studio.config import get_ark_api_key, get_ark_base_url, get_tos_config


class VolcAuthRequiredError(RuntimeError):
    """Raised when ARK_API_KEY is missing or rejected."""


class VolcAPIError(RuntimeError):
    """Raised when a Volcengine Ark API request or task fails."""


VOLC_VIDEO_PRESETS: dict[str, dict[str, Any]] = {
    "seedance-2.5": {
        "model_id": "doubao-seedance-2-5-260628",
        "supports_audio": True,
        "supports_ref": True,
        "desc": "Seedance 2.5 旗舰版（声画同步、首尾帧、全能多图/视频参考、4-30s）",
    },
    "seedance-2.5-flash": {
        "model_id": "doubao-seedance-2-5-flash-261115",
        "supports_audio": True,
        "supports_ref": True,
        "desc": "Seedance 2.5 Flash 快速高性价比版（声画同步、首尾帧、多图参考）",
    },
    "seedance-2.0": {
        "model_id": "doubao-seedance-2-0-260128",
        "supports_audio": True,
        "supports_ref": True,
        "desc": "Seedance 2.0 标准版（原生声画同步、4-15s）",
    },
    "seedance-1.5-pro": {
        "model_id": "doubao-seedance-1-5-pro-251215",
        "supports_audio": True,
        "supports_ref": False,
        "desc": "Seedance 1.5 Pro（声画同步、文生/首尾帧）",
    },
    "seedance-1.0-pro": {
        "model_id": "doubao-seedance-1-0-pro-250528",
        "supports_audio": False,
        "supports_ref": False,
        "desc": "Seedance 1.0 Pro（纯画面、1080p 首尾帧/文生）",
    },
    "seedance-1.0-lite-t2v": {
        "model_id": "doubao-seedance-1-0-lite-t2v-250428",
        "supports_audio": False,
        "supports_ref": False,
        "desc": "Seedance 1.0 Lite 文生视频",
    },
    "seedance-1.0-lite-i2v": {
        "model_id": "doubao-seedance-1-0-lite-i2v-250428",
        "supports_audio": False,
        "supports_ref": True,
        "desc": "Seedance 1.0 Lite 图生/参考图视频",
    },
}

VOLC_IMAGE_PRESETS: dict[str, dict[str, str]] = {
    "seedream-5.5": {
        "model_id": "doubao-seedream-5-5-261028",
        "desc": "即梦 Seedream 5.5 旗舰文生图/多图参考生关键帧",
    },
    "seedream-5.0-pro": {
        "model_id": "doubao-seedream-5-0-pro-260628",
        "desc": "Seedream 5.0 Pro 精准构图与编辑",
    },
    "seedream-5.0-flash": {
        "model_id": "doubao-seedream-5-0-flash-260915",
        "desc": "Seedream 5.0 Flash 快速生图",
    },
    "seedream-4.0": {
        "model_id": "doubao-seedream-4-0-260415",
        "desc": "Seedream 4.0 高清生图",
    },
}


def resolve_volc_video_model(name_or_id: Optional[str]) -> tuple[str, dict[str, Any]]:
    """Resolve preset alias, ARK_VIDEO_MODEL env var, or raw Model/Endpoint ID."""
    raw = (name_or_id or "").strip() or os.environ.get("ARK_VIDEO_MODEL", "").strip() or "seedance-2.5"
    if raw in VOLC_VIDEO_PRESETS:
        meta = dict(VOLC_VIDEO_PRESETS[raw])
        meta["alias"] = raw
        meta["custom"] = False
        return str(meta["model_id"]), meta
    return raw, {
        "alias": raw,
        "model_id": raw,
        "supports_audio": True,
        "supports_ref": True,
        "custom": True,
        "desc": "Custom Volcengine Ark Model / Endpoint ID",
    }


def resolve_volc_image_model(name_or_id: Optional[str]) -> str:
    """Resolve Seedream image model alias or pass through raw Model/Endpoint ID."""
    raw = (name_or_id or "").strip() or os.environ.get("ARK_IMAGE_MODEL", "").strip() or "seedream-5.5"
    if raw in VOLC_IMAGE_PRESETS:
        return VOLC_IMAGE_PRESETS[raw]["model_id"]
    return raw


def is_remote_uri(uri_or_path: str) -> bool:
    """Return True if value is an HTTP(S), Volc asset://, or data: URI."""
    low = uri_or_path.strip().lower()
    return low.startswith("https://") or low.startswith("http://") or low.startswith("asset://") or low.startswith("data:")


def encode_image_data_uri(path: Path) -> str:
    """Encode a local image as a lowercase-format data:image/<fmt>;base64,... Data URL."""
    if not path.is_file():
        raise FileNotFoundError(f"Image file not found: {path}")
    with Image.open(path) as img:
        orig_fmt = (img.format or "PNG").upper()
        if orig_fmt in ("JPEG", "JPG"):
            fmt = "jpeg"
            out_img = img.convert("RGB") if img.mode not in ("RGB", "L") else img
            save_fmt = "JPEG"
        elif orig_fmt == "WEBP":
            fmt = "webp"
            out_img = img.convert("RGBA") if img.mode == "P" else img
            save_fmt = "WEBP"
        elif orig_fmt == "BMP":
            fmt = "bmp"
            out_img = img.convert("RGB") if img.mode not in ("RGB", "L") else img
            save_fmt = "BMP"
        else:
            fmt = "png"
            out_img = img.convert("RGBA") if img.mode not in ("RGB", "RGBA", "L", "LA") else img
            save_fmt = "PNG"
        buf = io.BytesIO()
        out_img.save(buf, format=save_fmt)
        b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/{fmt};base64,{b64}"


def _sigv4_sign(key: bytes, msg: str) -> bytes:
    return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()


def _sigv4_signing_key(secret_key: str, date_stamp: str, region: str, service: str = "s3") -> bytes:
    k_date = _sigv4_sign(("AWS4" + secret_key).encode("utf-8"), date_stamp)
    k_region = _sigv4_sign(k_date, region)
    k_service = _sigv4_sign(k_region, service)
    return _sigv4_sign(k_service, "aws4_request")


def build_tos_presigned_url(
    host: str,
    object_key: str,
    tos_cfg: dict[str, str],
    *,
    expires_sec: int = 86400,
    now_utc: Optional[datetime.datetime] = None,
) -> str:
    """Build an AWS SigV4 presigned GET URL for Volcengine TOS S3-compatible endpoint."""
    now = now_utc or datetime.datetime.now(datetime.timezone.utc)
    amz_date = now.strftime("%Y%m%dT%H%M%SZ")
    date_stamp = now.strftime("%Y%m%d")
    region = tos_cfg["region"]
    ak = tos_cfg["access_key"]
    sk = tos_cfg["secret_key"]

    canonical_uri = "/" + urllib.parse.quote(object_key.lstrip("/"), safe="/-_.~")
    credential_scope = f"{date_stamp}/{region}/s3/aws4_request"
    query_params = {
        "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
        "X-Amz-Credential": f"{ak}/{credential_scope}",
        "X-Amz-Date": amz_date,
        "X-Amz-Expires": str(int(expires_sec)),
        "X-Amz-SignedHeaders": "host",
    }
    canonical_qs = "&".join(
        f"{urllib.parse.quote(k, safe='-_.~')}={urllib.parse.quote(v, safe='-_.~')}"
        for k, v in sorted(query_params.items())
    )
    canonical_headers = f"host:{host}\n"
    canonical_request = f"GET\n{canonical_uri}\n{canonical_qs}\n{canonical_headers}\nhost\nUNSIGNED-PAYLOAD"
    string_to_sign = (
        f"AWS4-HMAC-SHA256\n{amz_date}\n{credential_scope}\n"
        f"{hashlib.sha256(canonical_request.encode('utf-8')).hexdigest()}"
    )
    signing_key = _sigv4_signing_key(sk, date_stamp, region, "s3")
    signature = hmac.new(signing_key, string_to_sign.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"https://{host}{canonical_uri}?{canonical_qs}&X-Amz-Signature={signature}"


def tos_upload_and_presign(
    local_path: Path,
    tos_cfg: dict[str, str],
    *,
    expires_sec: int = 86400,
) -> str:
    """Upload a local media file to Volcengine TOS (S3-compatible SigV4 PUT) and return presigned GET URL."""
    if not local_path.is_file():
        raise FileNotFoundError(f"Local media file not found for TOS upload: {local_path}")
    data = local_path.read_bytes()
    sha_prefix = hashlib.sha256(data).hexdigest()[:12]
    safe_name = re.sub(r"[^a-zA-Z0-9._-]", "_", local_path.name)
    object_key = f"h3studio/{sha_prefix}_{safe_name}"

    bucket = tos_cfg["bucket"]
    region = tos_cfg["region"]
    ak = tos_cfg["access_key"]
    sk = tos_cfg["secret_key"]
    host = f"{bucket}.tos-s3-{region}.volces.com"

    now = datetime.datetime.now(datetime.timezone.utc)
    amz_date = now.strftime("%Y%m%dT%H%M%SZ")
    date_stamp = now.strftime("%Y%m%d")
    payload_hash = hashlib.sha256(data).hexdigest()

    canonical_uri = "/" + urllib.parse.quote(object_key, safe="/-_.~")
    canonical_headers = f"host:{host}\nx-amz-content-sha256:{payload_hash}\nx-amz-date:{amz_date}\n"
    signed_headers = "host;x-amz-content-sha256;x-amz-date"
    canonical_request = f"PUT\n{canonical_uri}\n\n{canonical_headers}\n{signed_headers}\n{payload_hash}"
    credential_scope = f"{date_stamp}/{region}/s3/aws4_request"
    string_to_sign = (
        f"AWS4-HMAC-SHA256\n{amz_date}\n{credential_scope}\n"
        f"{hashlib.sha256(canonical_request.encode('utf-8')).hexdigest()}"
    )
    signing_key = _sigv4_signing_key(sk, date_stamp, region, "s3")
    signature = hmac.new(signing_key, string_to_sign.encode("utf-8"), hashlib.sha256).hexdigest()
    auth_header = (
        f"AWS4-HMAC-SHA256 Credential={ak}/{credential_scope}, "
        f"SignedHeaders={signed_headers}, Signature={signature}"
    )

    content_type = "video/mp4" if local_path.suffix.lower() == ".mp4" else "application/octet-stream"
    put_url = f"https://{host}{canonical_uri}"
    resp = requests.put(
        put_url,
        data=data,
        headers={
            "Host": host,
            "Content-Type": content_type,
            "x-amz-content-sha256": payload_hash,
            "x-amz-date": amz_date,
            "Authorization": auth_header,
        },
        timeout=300,
    )
    if resp.status_code not in (200, 201, 204):
        raise VolcAPIError(f"Volcengine TOS upload failed ({resp.status_code}): {resp.text[:500]}")

    return build_tos_presigned_url(host, object_key, tos_cfg, expires_sec=expires_sec, now_utc=now)


def _resolve_image_uri(uri_or_path: str, story_dir: Path) -> str:
    if is_remote_uri(uri_or_path):
        return uri_or_path
    p = Path(uri_or_path)
    resolved = p if p.is_absolute() else (story_dir / p).resolve()
    return encode_image_data_uri(resolved)


def _pick_rgb_video_for_fallback(local_video: Path) -> Path:
    """Prefer *_shaded.mp4 if local_video is a *_depth.mp4 Blender previs video."""
    name = local_video.name
    if name.endswith("_depth.mp4"):
        shaded = local_video.with_name(name[: -len("_depth.mp4")] + "_shaded.mp4")
        if shaded.is_file():
            return shaded
    return local_video


def build_volc_task_payload(
    *,
    model_id: str,
    model_meta: dict[str, Any],
    mode: str,
    prompt: str,
    ratio: str,
    resolution: str,
    duration_sec: float,
    story_dir: Path,
    first_frame: Optional[str] = None,
    last_frame: Optional[str] = None,
    ref_images: Optional[list[str]] = None,
    ref_videos: Optional[list[str]] = None,
    control_video: Optional[str] = None,
    seed: Optional[int] = None,
    generate_audio: bool = True,
    watermark: bool = False,
    camera_fixed: Optional[bool] = None,
    return_last_frame: bool = True,
    local_video_fallback: str = "keyframes",
    keyframe_extractor: Optional[Callable[[Path, Path, str, int], list[Path]]] = None,
    tos_cfg: Optional[dict[str, str]] = None,
) -> tuple[dict[str, Any], list[str]]:
    """Build a Volcengine Ark /contents/generations/tasks JSON body and notices."""
    notices: list[str] = []
    content: list[dict[str, Any]] = []

    if mode == "fl2va":
        if last_frame and not first_frame:
            raise VolcAPIError(
                "Volcengine Ark does not support last_frame without first_frame; provide first_frame or set chain_from_previous=True."
            )
        if first_frame:
            content.append(
                {
                    "type": "image_url",
                    "image_url": {"url": _resolve_image_uri(first_frame, story_dir)},
                    "role": "first_frame",
                }
            )
        if last_frame:
            content.append(
                {
                    "type": "image_url",
                    "image_url": {"url": _resolve_image_uri(last_frame, story_dir)},
                    "role": "last_frame",
                }
            )
    elif mode == "ref2va":
        for img_ref in ref_images or []:
            content.append(
                {
                    "type": "image_url",
                    "image_url": {"url": _resolve_image_uri(img_ref, story_dir)},
                    "role": "reference_image",
                }
            )

        video_sources: list[str] = list(ref_videos or [])
        if control_video and control_video not in video_sources:
            video_sources.append(control_video)

        for v_idx, v_src in enumerate(video_sources):
            if is_remote_uri(v_src):
                content.append(
                    {
                        "type": "video_url",
                        "video_url": {"url": v_src},
                        "role": "reference_video",
                    }
                )
            else:
                local_v = Path(v_src)
                if not local_v.is_absolute():
                    local_v = (story_dir / local_v).resolve()
                if not local_v.is_file():
                    raise FileNotFoundError(f"Video file not found: {local_v}")

                if tos_cfg is not None:
                    presigned = tos_upload_and_presign(local_v, tos_cfg)
                    content.append(
                        {
                            "type": "video_url",
                            "video_url": {"url": presigned},
                            "role": "reference_video",
                        }
                    )
                    notices.append(f"Uploaded local video '{local_v.name}' to TOS for reference_video.")
                elif local_video_fallback == "keyframes":
                    if keyframe_extractor is None:
                        from h3studio.media import extract_multi_keyframes

                        keyframe_extractor = extract_multi_keyframes
                    src_for_kf = _pick_rgb_video_for_fallback(local_v)
                    kf_dir = story_dir / ".build" / "volc_video_kf"
                    kf_paths = keyframe_extractor(src_for_kf, kf_dir, f"v{v_idx}_{src_for_kf.stem}", 3)
                    for kf_p in kf_paths:
                        content.append(
                            {
                                "type": "image_url",
                                "image_url": {"url": encode_image_data_uri(kf_p)},
                                "role": "reference_image",
                            }
                        )
                    notices.append(
                        f"VOLC_TOS_BUCKET not set: extracted {len(kf_paths)} keyframes from '{src_for_kf.name}' as reference_image fallback."
                    )
                else:
                    raise VolcAPIError(
                        f"Local video '{local_v}' cannot be sent directly to Volcengine Ark without an https:// URL, asset:// ID, or VOLC_TOS_BUCKET credentials."
                    )

    content.append({"type": "text", "text": prompt})

    payload: dict[str, Any] = {
        "model": model_id,
        "content": content,
        "ratio": ratio,
        "resolution": resolution,
        "duration": max(4, int(round(duration_sec))),
        "watermark": bool(watermark),
    }
    if seed is not None:
        payload["seed"] = int(seed)
    if camera_fixed is not None and mode != "ref2va":
        payload["camera_fixed"] = bool(camera_fixed)
    if model_meta.get("supports_audio", True):
        payload["generate_audio"] = bool(generate_audio)
    if return_last_frame:
        payload["return_last_frame"] = True

    return payload, notices


def redact_payload_for_preview(payload: dict[str, Any]) -> dict[str, Any]:
    """Return a copy of payload with long base64 data URIs truncated for readable .build/ inspection."""
    cloned = copy.deepcopy(payload)
    for item in cloned.get("content", []):
        for key in ("image_url", "video_url"):
            obj = item.get(key)
            if isinstance(obj, dict) and isinstance(obj.get("url"), str):
                url = obj["url"]
                if url.startswith("data:") and len(url) > 96:
                    header = url.split(",", 1)[0]
                    obj["url"] = f"<{header},... len={len(url)}>"
    return cloned


def check_volc_status() -> dict[str, Any]:
    """Verify ARK_API_KEY configuration and test Volcengine Ark task endpoint reachability."""
    api_key = get_ark_api_key()
    base_url = get_ark_base_url()
    tos_configured = get_tos_config() is not None
    if not api_key:
        return {
            "authenticated": False,
            "reason": "missing_ark_api_key",
            "base_url": base_url,
            "tos_configured": tos_configured,
        }

    url = f"{base_url}/contents/generations/tasks"
    try:
        resp = requests.get(
            url,
            params={"page_num": 1, "page_size": 1},
            headers={"Authorization": f"Bearer {api_key}"},
            timeout=10,
        )
    except requests.RequestException as exc:
        return {
            "authenticated": False,
            "reason": f"network_error: {exc}",
            "base_url": base_url,
            "tos_configured": tos_configured,
        }

    if resp.status_code in (401, 403):
        return {
            "authenticated": False,
            "reason": f"http_{resp.status_code}: {resp.text[:300]}",
            "base_url": base_url,
            "tos_configured": tos_configured,
        }
    if resp.status_code >= 500:
        return {
            "authenticated": False,
            "reason": f"http_{resp.status_code}: {resp.text[:300]}",
            "base_url": base_url,
            "tos_configured": tos_configured,
        }
    return {
        "authenticated": True,
        "reason": "ok",
        "base_url": base_url,
        "tos_configured": tos_configured,
    }


def _strip_rejected_optional_fields(payload: dict[str, Any], err_text: str) -> Optional[dict[str, Any]]:
    lower = err_text.lower()
    stripped = copy.deepcopy(payload)
    changed = False
    for opt_field in ("generate_audio", "return_last_frame", "camera_fixed", "ratio", "resolution"):
        if opt_field in stripped and opt_field in lower:
            del stripped[opt_field]
            changed = True
    return stripped if changed else None


def submit_and_wait_volc_video_task(
    payload: dict[str, Any],
    output_mp4: Path,
    *,
    last_frame_out: Optional[Path] = None,
    poll_interval: float = 4.0,
    timeout_sec: int = 1800,
) -> dict[str, Any]:
    """Create a Volcengine Ark video task, poll until completion, and download the MP4."""
    api_key = get_ark_api_key()
    if not api_key:
        raise VolcAuthRequiredError(
            "ARK_API_KEY is not set. Add ARK_API_KEY=... to .env or export it in your shell."
        )

    base_url = get_ark_base_url()
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    create_url = f"{base_url}/contents/generations/tasks"

    resp = requests.post(create_url, headers=headers, json=payload, timeout=60)
    if resp.status_code == 400:
        retried_payload = _strip_rejected_optional_fields(payload, resp.text)
        if retried_payload is not None:
            resp = requests.post(create_url, headers=headers, json=retried_payload, timeout=60)

    if resp.status_code in (401, 403):
        raise VolcAuthRequiredError(f"Volcengine Ark auth failed ({resp.status_code}): {resp.text}")
    if resp.status_code not in (200, 201):
        raise VolcAPIError(f"Volcengine Ark create task failed ({resp.status_code}): {resp.text}")

    created = resp.json()
    task_id = created.get("id")
    if not task_id:
        raise VolcAPIError(f"Volcengine Ark create task response missing 'id': {created}")

    get_url = f"{base_url}/contents/generations/tasks/{task_id}"
    deadline = time.monotonic() + timeout_sec
    while True:
        poll_resp = requests.get(get_url, headers={"Authorization": f"Bearer {api_key}"}, timeout=30)
        if poll_resp.status_code != 200:
            raise VolcAPIError(f"Failed polling task {task_id} ({poll_resp.status_code}): {poll_resp.text}")
        data = poll_resp.json()
        status = str(data.get("status", "")).lower()

        if status == "succeeded":
            content_obj = data.get("content") or {}
            video_url = content_obj.get("video_url")
            if not video_url:
                raise VolcAPIError(f"Task {task_id} succeeded without content.video_url: {data}")

            output_mp4.parent.mkdir(parents=True, exist_ok=True)
            with requests.get(video_url, stream=True, timeout=300) as dl:
                dl.raise_for_status()
                with open(output_mp4, "wb") as fh:
                    for chunk in dl.iter_content(chunk_size=65536):
                        if chunk:
                            fh.write(chunk)

            if last_frame_out and content_obj.get("last_frame_url"):
                last_frame_out.parent.mkdir(parents=True, exist_ok=True)
                lf_resp = requests.get(content_obj["last_frame_url"], timeout=60)
                if lf_resp.status_code == 200:
                    last_frame_out.write_bytes(lf_resp.content)

            return {
                "task_id": task_id,
                "model": data.get("model") or payload.get("model"),
                "usage": data.get("usage"),
                "video_url": video_url,
            }

        if status in ("failed", "cancelled", "expired"):
            raise VolcAPIError(f"Volcengine task {task_id} ended with status '{status}': {json.dumps(data, ensure_ascii=False)}")

        if time.monotonic() >= deadline:
            raise VolcAPIError(f"Timed out waiting for Volcengine task {task_id} after {timeout_sec}s.")
        time.sleep(poll_interval)


def generate_keyframe_volcengine(
    prompt: str,
    output_png: Path,
    *,
    ref_images: Optional[list[Path]] = None,
    model: Optional[str] = None,
    size: str = "2K",
    watermark: bool = False,
) -> Path:
    """Generate a keyframe image using Volcengine Ark Seedream (/images/generations)."""
    api_key = get_ark_api_key()
    if not api_key:
        raise VolcAuthRequiredError(
            "ARK_API_KEY is not set. Add ARK_API_KEY=... to .env or export it in your shell."
        )

    base_url = get_ark_base_url()
    resolved_model = resolve_volc_image_model(model)
    body: dict[str, Any] = {
        "model": resolved_model,
        "prompt": prompt,
        "size": size,
        "response_format": "b64_json",
        "watermark": bool(watermark),
    }
    if ref_images:
        encoded = [encode_image_data_uri(p) for p in ref_images]
        body["image"] = encoded[0] if len(encoded) == 1 else encoded

    resp = requests.post(
        f"{base_url}/images/generations",
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        json=body,
        timeout=120,
    )
    if resp.status_code in (401, 403):
        raise VolcAuthRequiredError(f"Volcengine Ark auth failed ({resp.status_code}): {resp.text}")
    if resp.status_code != 200:
        raise VolcAPIError(f"Volcengine Seedream image generation failed ({resp.status_code}): {resp.text}")

    data = resp.json()
    items = data.get("data") or []
    if not items:
        raise VolcAPIError(f"No image returned by Seedream API: {json.dumps(data)[:500]}")

    first = items[0]
    if first.get("b64_json"):
        raw = base64.b64decode(first["b64_json"])
    elif first.get("url"):
        img_resp = requests.get(first["url"], timeout=120)
        img_resp.raise_for_status()
        raw = img_resp.content
    else:
        raise VolcAPIError(f"Unexpected Seedream response item: {first}")

    output_png.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(io.BytesIO(raw)) as img:
        img.save(output_png, format="PNG")
    return output_png
