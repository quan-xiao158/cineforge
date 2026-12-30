"""Bella OpenAI-compatible image generation & editing client.

Only ``BELLA_API_KEY`` is read from the environment / ``.env``. All other
endpoint and runtime settings are intentionally hardcoded here.
"""

from __future__ import annotations

import base64
import io
import json
import mimetypes
import os
import tempfile
import time
from contextlib import ExitStack
from pathlib import Path
from typing import Any, Mapping, Optional, Sequence
from urllib.parse import urlparse

import requests
from PIL import Image

from h3studio.config import get_bella_api_key, load_dotenv_if_present

BELLA_BASE_URL = "https://openapi-ait.ke.com/v1"
BELLA_TIMEOUT_SECONDS = 360.0
BELLA_DOWNLOAD_TIMEOUT_SECONDS = 30.0
BELLA_SAVE_TIMEOUT_SECONDS = 120.0
BELLA_MAX_IMAGE_BYTES = 25 * 1024 * 1024
BELLA_RETRIES = 1

BELLA_IMAGE_MODELS: dict[str, dict[str, str]] = {
    "doubao-seedream-5.5-edits": {
        "default_size": "2048x2048",
        "desc": "Bella Doubao Seedream 5.5 Edits（文生图 / 多图参考编辑）",
    },
    "gpt-image-2-edits": {
        "default_size": "1024x1024",
        "desc": "Bella GPT Image 2 Edits（文生图 / 多图参考编辑）",
    },
}
DEFAULT_BELLA_IMAGE_MODEL = "doubao-seedream-5.5-edits"

BELLA_SEEDREAM_SIZES = frozenset(
    {
        "1024x1024",
        "1536x1024",
        "1024x1536",
        "2048x2048",
        "2048x1152",
        "1152x2048",
    }
)


class BellaError(RuntimeError):
    """Base exception for Bella client errors."""


class BellaConfigError(BellaError):
    """Raised when BELLA_API_KEY is missing."""


class BellaAPIError(BellaError):
    """Raised when a Bella HTTP request fails or returns an invalid payload."""

    def __init__(self, message: str, status_code: int | None = None) -> None:
        super().__init__(message)
        self.status_code = status_code


def resolve_bella_image_model(model: Optional[str] = None) -> str:
    """Resolve and validate a selectable Bella image model name."""
    raw = (model or "").strip() or DEFAULT_BELLA_IMAGE_MODEL
    if raw not in BELLA_IMAGE_MODELS:
        allowed = ", ".join(BELLA_IMAGE_MODELS)
        raise ValueError(f"Unsupported Bella image model '{raw}'. Choose one of: {allowed}")
    return raw


def resolve_bella_image_size(model: str, size: Optional[str] = None) -> Optional[str]:
    """Return explicit size or the default size for the validated Bella model."""
    resolved_model = resolve_bella_image_model(model)
    raw = (size or "").strip()
    if raw:
        return raw
    return BELLA_IMAGE_MODELS[resolved_model]["default_size"]


class BellaImageClient:
    """Minimal synchronous client for Bella's OpenAI-compatible image endpoints."""

    def __init__(
        self,
        *,
        api_key: str | None = None,
        session: Any | None = None,
    ) -> None:
        if api_key is None:
            load_dotenv_if_present()
            self.api_key = get_bella_api_key()
        else:
            self.api_key = api_key.strip() or None
        self.session = session or requests

    def list_models(self) -> dict[str, Any]:
        """Call ``GET /models`` using Bearer authentication."""
        response = self._request_with_retries(
            "GET",
            self._url("/models"),
            bearer=True,
        )
        return self._decode_json_response(response)

    def generate_image(
        self,
        prompt: str,
        *,
        model: str = DEFAULT_BELLA_IMAGE_MODEL,
        size: str | None = None,
        n: int = 1,
        user: str | None = None,
        **extra: Any,
    ) -> dict[str, Any]:
        """Call ``POST /images/generations`` (JSON body, raw Authorization header)."""
        if not prompt or not prompt.strip():
            raise ValueError("prompt is required")
        if n < 1:
            raise ValueError("n must be >= 1")
        resolved_model = resolve_bella_image_model(model)
        resolved_size = resolve_bella_image_size(resolved_model, size)
        payload: dict[str, Any] = {
            **extra,
            "model": resolved_model,
            "prompt": prompt,
            "n": n,
        }
        if resolved_size is not None:
            payload["size"] = resolved_size
        if user is not None:
            payload["user"] = user
        response = self._request_with_retries(
            "POST",
            self._url("/images/generations"),
            json=payload,
        )
        result = self._decode_json_response(response)
        self._validate_image_data(result)
        return result

    def edit_image(
        self,
        images: Sequence[str | os.PathLike[str]],
        prompt: str,
        *,
        model: str = DEFAULT_BELLA_IMAGE_MODEL,
        size: str | None = None,
        n: int = 1,
        user: str | None = None,
        **extra: Any,
    ) -> dict[str, Any]:
        """Call ``POST /images/edits`` (multipart form, raw Authorization header).

        Note: Bella ``*-edits`` models accept ``n`` but may return only one image
        per request. Use ``generate_bella_images()`` for multi-image batches.
        """
        if not images:
            raise ValueError("at least one image is required")
        if not prompt or not prompt.strip():
            raise ValueError("prompt is required")
        if n < 1:
            raise ValueError("n must be >= 1")
        resolved_model = resolve_bella_image_model(model)
        resolved_size = resolve_bella_image_size(resolved_model, size)

        # Fail fast on missing credentials before fetching any remote reference images.
        self._require_api_key()
        with tempfile.TemporaryDirectory(prefix="bella-images-") as tmp_dir, ExitStack() as stack:
            files: list[tuple[str, tuple[Any, ...]]] = [
                ("prompt", (None, prompt)),
                ("model", (None, resolved_model)),
                ("n", (None, str(n))),
            ]
            if resolved_size is not None:
                files.append(("size", (None, resolved_size)))
            if user is not None:
                files.append(("user", (None, user)))
            for name, value in extra.items():
                if value is not None:
                    files.append((name, (None, self._encode_form_value(value))))

            for index, source in enumerate(images):
                path = self._materialize_image(source, Path(tmp_dir), index)
                file_obj = stack.enter_context(path.open("rb"))
                mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
                files.append(("image", (path.name, file_obj, mime)))

            response = self._request_with_retries(
                "POST",
                self._url("/images/edits"),
                files=files,
            )

        result = self._decode_json_response(response)
        self._validate_image_data(result)
        return result

    @staticmethod
    def _url(path: str) -> str:
        return f"{BELLA_BASE_URL.rstrip('/')}/{path.lstrip('/')}"

    def _require_api_key(self) -> str:
        if not self.api_key:
            raise BellaConfigError(
                "BELLA_API_KEY is not configured. Set BELLA_API_KEY=... in .env or export it in your shell."
            )
        return self.api_key

    def _auth_headers(self, *, bearer: bool = False) -> dict[str, str]:
        api_key = self._require_api_key()
        return {"Authorization": f"Bearer {api_key}" if bearer else api_key}

    def _request_with_retries(
        self,
        method: str,
        url: str,
        *,
        bearer: bool = False,
        files: list[tuple[str, tuple[Any, ...]]] | None = None,
        timeout: float = BELLA_TIMEOUT_SECONDS,
        **kwargs: Any,
    ) -> Any:
        headers = self._auth_headers(bearer=bearer)
        request_kwargs = dict(kwargs)
        if files is not None:
            request_kwargs["files"] = files

        sender = self.session.get if method == "GET" else self.session.post
        last_error: Exception | None = None
        for attempt in range(BELLA_RETRIES + 1):
            if files is not None:
                for field_name, field_value in files:
                    if field_name == "image":
                        field_value[1].seek(0)
            try:
                response = sender(
                    url,
                    headers=headers,
                    timeout=timeout,
                    **request_kwargs,
                )
                if response.status_code < 500 or attempt >= BELLA_RETRIES:
                    return response
                close = getattr(response, "close", None)
                if close:
                    close()
            except requests.RequestException as exc:
                last_error = exc
                if attempt >= BELLA_RETRIES:
                    raise BellaAPIError(f"Bella request failed: {exc}") from exc
            time.sleep(min(2**attempt, 5))
        raise BellaAPIError(f"Bella request failed: {last_error}")

    def _materialize_image(
        self,
        source: str | os.PathLike[str],
        directory: Path,
        index: int,
    ) -> Path:
        value = str(source)
        parsed = urlparse(value)
        if parsed.scheme in {"http", "https"}:
            suffix = Path(parsed.path).suffix or ".png"
            destination = directory / f"remote-{index}{suffix[:16]}"
            response = self.session.get(
                value,
                stream=True,
                timeout=BELLA_DOWNLOAD_TIMEOUT_SECONDS,
            )
            try:
                response.raise_for_status()
                total = 0
                with destination.open("wb") as output:
                    for chunk in response.iter_content(chunk_size=1024 * 1024):
                        if not chunk:
                            continue
                        total += len(chunk)
                        if total > BELLA_MAX_IMAGE_BYTES:
                            raise BellaAPIError(
                                f"remote image exceeds {BELLA_MAX_IMAGE_BYTES} bytes"
                            )
                        output.write(chunk)
            finally:
                close = getattr(response, "close", None)
                if close:
                    close()
            return destination
        if parsed.scheme:
            raise ValueError(f"unsupported image URI scheme: {parsed.scheme}")
        path = Path(value).expanduser().resolve()
        if not path.is_file():
            raise FileNotFoundError(path)
        if path.stat().st_size > BELLA_MAX_IMAGE_BYTES:
            raise ValueError(f"image exceeds {BELLA_MAX_IMAGE_BYTES} bytes: {path}")
        return path

    @staticmethod
    def _encode_form_value(value: Any) -> str:
        if isinstance(value, (dict, list, tuple, bool)):
            return json.dumps(value, ensure_ascii=False, separators=(",", ":"))
        return str(value)

    @staticmethod
    def _validate_image_data(payload: Mapping[str, Any]) -> None:
        data = payload.get("data")
        if not isinstance(data, list) or not data:
            raise BellaAPIError(f"Bella returned no generated image: {str(payload)[:1000]}")

    @staticmethod
    def _decode_json_response(response: Any) -> dict[str, Any]:
        try:
            payload = response.json()
        except (TypeError, ValueError) as exc:
            raise BellaAPIError(
                "Bella returned a non-JSON response",
                status_code=response.status_code,
            ) from exc
        if not isinstance(payload, dict):
            raise BellaAPIError(
                "Bella response must be a JSON object",
                status_code=response.status_code,
            )
        if response.status_code >= 400:
            detail = str(payload.get("error") or payload.get("message") or payload)[:1000]
            raise BellaAPIError(
                f"Bella HTTP {response.status_code}: {detail}",
                status_code=response.status_code,
            )
        return payload


def _infer_image_suffix(contents: bytes, media_type: str = "") -> str:
    normalized = media_type.lower()
    if normalized in {"image/jpeg", "image/jpg"} or contents.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if normalized == "image/webp" or (
        contents.startswith(b"RIFF") and contents[8:12] == b"WEBP"
    ):
        return ".webp"
    return ".png"


def extract_bella_image_bytes(
    item: Mapping[str, Any],
    *,
    timeout: float = BELLA_SAVE_TIMEOUT_SECONDS,
    session: Any | None = None,
) -> tuple[bytes, str]:
    """Decode ``b64_json`` (with optional data URI prefix) or download ``url``."""
    http = session or requests
    media_type = ""
    if item.get("b64_json"):
        encoded = str(item["b64_json"])
        if encoded.startswith("data:") and "," in encoded:
            header, encoded = encoded.split(",", 1)
            media_type = header[5:].split(";", 1)[0]
        return base64.b64decode(encoded), media_type
    if item.get("url"):
        response = http.get(str(item["url"]), timeout=timeout)
        response.raise_for_status()
        media_type = response.headers.get("content-type", "").split(";", 1)[0]
        return response.content, media_type
    raise BellaAPIError(f"Bella image item missing 'b64_json' and 'url': {str(item)[:300]}")


def save_bella_images(
    payload: Mapping[str, Any],
    output_dir: str | os.PathLike[str],
    *,
    prefix: str = "bella",
    timeout: float = BELLA_SAVE_TIMEOUT_SECONDS,
    session: Any | None = None,
) -> list[Path]:
    """Decode ``b64_json`` or download ``url`` items from a Bella image response."""
    output = Path(output_dir).expanduser().resolve()
    output.mkdir(parents=True, exist_ok=True)
    saved: list[Path] = []
    for index, item in enumerate(payload.get("data") or [], 1):
        if not isinstance(item, Mapping):
            continue
        if not item.get("b64_json") and not item.get("url"):
            continue
        contents, media_type = extract_bella_image_bytes(item, timeout=timeout, session=session)
        destination = output / f"{prefix}-{index}{_infer_image_suffix(contents, media_type)}"
        destination.write_bytes(contents)
        saved.append(destination)
    if not saved:
        raise BellaAPIError("Bella image API returned no saveable image")
    return saved


def _write_image_to_path(contents: bytes, output_path: Path) -> Path:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    suffix = output_path.suffix.lower()
    if suffix in {"", ".png"}:
        with Image.open(io.BytesIO(contents)) as img:
            img.save(output_path, format="PNG")
    elif suffix in {".jpg", ".jpeg"}:
        with Image.open(io.BytesIO(contents)) as img:
            out_img = img.convert("RGB") if img.mode not in ("RGB", "L") else img
            out_img.save(output_path, format="JPEG", quality=95)
    elif suffix == ".webp":
        with Image.open(io.BytesIO(contents)) as img:
            img.save(output_path, format="WEBP")
    else:
        output_path.write_bytes(contents)
    return output_path


def generate_bella_image(
    prompt: str,
    output_path: str | os.PathLike[str],
    *,
    ref_images: Optional[Sequence[str | os.PathLike[str]]] = None,
    model: Optional[str] = None,
    size: Optional[str] = None,
    user: Optional[str] = None,
    extra: Optional[Mapping[str, Any]] = None,
    client: Optional[BellaImageClient] = None,
) -> Path:
    """Generate a single image via Bella (edits endpoint when ref_images are provided)."""
    resolved_model = resolve_bella_image_model(model)
    active_client = client or BellaImageClient()
    kwargs = dict(extra or {})
    if ref_images:
        payload = active_client.edit_image(
            ref_images,
            prompt,
            model=resolved_model,
            size=size,
            n=1,
            user=user,
            **kwargs,
        )
    else:
        payload = active_client.generate_image(
            prompt,
            model=resolved_model,
            size=size,
            n=1,
            user=user,
            **kwargs,
        )
    first = next((item for item in payload.get("data") or [] if isinstance(item, Mapping)), None)
    if first is None:
        raise BellaAPIError("Bella image API returned no saveable image")
    contents, _ = extract_bella_image_bytes(first, session=active_client.session)
    return _write_image_to_path(contents, Path(output_path))


def generate_bella_images(
    prompt: str,
    output_dir: str | os.PathLike[str],
    *,
    ref_images: Optional[Sequence[str | os.PathLike[str]]] = None,
    model: Optional[str] = None,
    size: Optional[str] = None,
    n: int = 1,
    prefix: str = "bella",
    user: Optional[str] = None,
    extra: Optional[Mapping[str, Any]] = None,
    client: Optional[BellaImageClient] = None,
) -> list[Path]:
    """Generate one or more images into output_dir.

    For edit requests (with ``ref_images``), sends ``n`` separate ``n=1`` calls
    because Bella ``*-edits`` models currently return only one image per call.
    """
    if n < 1:
        raise ValueError("n must be >= 1")
    resolved_model = resolve_bella_image_model(model)
    active_client = client or BellaImageClient()
    kwargs = dict(extra or {})

    if not ref_images:
        payload = active_client.generate_image(
            prompt,
            model=resolved_model,
            size=size,
            n=n,
            user=user,
            **kwargs,
        )
        return save_bella_images(payload, output_dir, prefix=prefix, session=active_client.session)

    output = Path(output_dir).expanduser().resolve()
    output.mkdir(parents=True, exist_ok=True)
    saved: list[Path] = []
    for index in range(1, n + 1):
        payload = active_client.edit_image(
            ref_images,
            prompt,
            model=resolved_model,
            size=size,
            n=1,
            user=user,
            **kwargs,
        )
        first = next((item for item in payload.get("data") or [] if isinstance(item, Mapping)), None)
        if first is None:
            raise BellaAPIError("Bella image API returned no saveable image")
        contents, media_type = extract_bella_image_bytes(first, session=active_client.session)
        destination = output / f"{prefix}-{index}{_infer_image_suffix(contents, media_type)}"
        destination.write_bytes(contents)
        saved.append(destination)
    return saved


def check_bella_status(session: Any | None = None) -> dict[str, Any]:
    """Non-blocking check for BELLA_API_KEY and GET /models reachability."""
    load_dotenv_if_present()
    api_key = get_bella_api_key()
    models = list(BELLA_IMAGE_MODELS)
    if not api_key:
        return {
            "authenticated": False,
            "reason": "missing_bella_api_key",
            "base_url": BELLA_BASE_URL,
            "models": models,
        }

    http = session or requests
    try:
        resp = http.get(
            f"{BELLA_BASE_URL.rstrip('/')}/models",
            headers={"Authorization": f"Bearer {api_key}"},
            timeout=10,
        )
    except requests.RequestException as exc:
        return {
            "authenticated": False,
            "reason": f"network_error: {exc}",
            "base_url": BELLA_BASE_URL,
            "models": models,
        }

    if resp.status_code in (401, 403):
        return {
            "authenticated": False,
            "reason": f"http_{resp.status_code}: {resp.text[:300]}",
            "base_url": BELLA_BASE_URL,
            "models": models,
        }
    if resp.status_code >= 500:
        return {
            "authenticated": False,
            "reason": f"http_{resp.status_code}: {resp.text[:300]}",
            "base_url": BELLA_BASE_URL,
            "models": models,
        }
    return {
        "authenticated": True,
        "reason": "ok",
        "base_url": BELLA_BASE_URL,
        "models": models,
    }
