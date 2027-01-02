"""Douyin watermark-free video, image-album, and pure original-sound downloader workflow.

Single-file AI & CLI utility aligned with `cineforge.workflows.media_proxy`:
  - Invoke via `uv run --no-sync python -m cineforge.workflows.douyin_downloader ...`
    (also works directly under stdlib `python3` with zero external pip dependencies).
  - Parses noisy Douyin App share text, short links, `/video/`, `/note/`,
    `?modal_id=`, and `/music/` original-sound aggregation pages without cookies.
  - Upgrades `/playwm/` video streams to 1080p `/play/` watermark-free MP4s.
  - Locates official unmixed `ies-music/*.mp3` streams on music pages (falling
    back to `extra.extract_item_id` creator origin video when needed).
  - Supports optional EBU R128 loudness normalization (e.g. `-14.0` LUFS),
    context-safe 3x2 JPEG contact sheet generation (`media_proxy`), and
    LocalCAS + SQLite `AssetRegistry` ingestion.
"""

from __future__ import annotations

import argparse
from dataclasses import asdict, dataclass, field
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.parse
from pathlib import Path
from typing import Any, Literal

UA_MOBILE = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) "
    "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1"
)
IES_ORIGIN = "https://" + "www.iesdouyin.com"

DownloadMode = Literal["video", "audio", "both"]
TargetType = Literal["aweme", "music"]
MediaKind = Literal["video", "images", "music"]


@dataclass
class MediaFileReport:
    """Metadata and local disk telemetry for a downloaded media artifact."""

    path: str
    size_bytes: int
    sha256: str
    duration_sec: float | None = None
    width: int | None = None
    height: int | None = None
    fps: float | None = None
    has_audio: bool | None = None
    catalog_asset_id: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class DouyinInspectResult:
    """Structured metadata returned by `inspect_douyin_link` without downloading media."""

    source_url: str
    target_type: TargetType
    item_id: str
    media_kind: MediaKind
    title: str
    author: str
    duration_sec: float | None = None
    image_count: int = 0
    has_pure_ies_music: bool = False
    origin_aweme_id: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class DouyinDownloadResult:
    """Structured result returned to AI agents and CLI callers after downloading."""

    info: DouyinInspectResult
    mode: DownloadMode
    output_dir: str
    video: MediaFileReport | None = None
    audio: MediaFileReport | None = None
    images_dir: str | None = None
    image_files: list[str] = field(default_factory=list)
    contact_sheet_jpg: str | None = None
    audio_source_kind: Literal["ies_music_pure", "video_extracted"] | None = None
    normalized_lufs: float | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _find_bin(name: str, fallbacks: list[str]) -> str | None:
    found = shutil.which(name)
    if found:
        return found
    for fb in fallbacks:
        if os.path.isfile(fb) and os.access(fb, os.X_OK):
            return fb
    return None


def _require_bin(name: str, fallbacks: list[str], install_hint: str) -> str:
    found = _find_bin(name, fallbacks)
    if not found:
        raise RuntimeError(f"Missing `{name}` binary. {install_hint}")
    return found


def extract_first_url(text: str) -> str:
    """Extract the first HTTP(S) URL from a Douyin share string or plain URL."""
    match = re.search(r"https?://[A-Za-z0-9._~:/?#\[\]@!$&'()*+,;=%-]+", (text or "").strip())
    if not match:
        raise ValueError("No valid http(s) Douyin link found in input text.")
    return match.group(0).rstrip(".,;!)>】」\"'")


def sanitize_filename(text: str, max_len: int = 42) -> str:
    """Sanitize a string for safe cross-platform filesystem paths."""
    if not text:
        return "douyin_media"
    cleaned = re.sub(r'[\\/:*?"<>|\r\n\t]+', "_", text)
    cleaned = re.sub(r"[^\w\u4e00-\u9fff@.\-_ ]+", "", cleaned).strip(" ._")
    cleaned = re.sub(r"\s+", "_", cleaned)
    if len(cleaned) > max_len:
        cleaned = cleaned[:max_len].rstrip(" ._")
    return cleaned or "douyin_media"


def _unique_path(dest: Path) -> Path:
    if not dest.exists():
        return dest
    stem, suffix, parent = dest.stem, dest.suffix, dest.parent
    idx = 1
    while True:
        candidate = parent / f"{stem}_{idx}{suffix}"
        if not candidate.exists():
            return candidate
        idx += 1


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def _probe_media_file(path: Path) -> MediaFileReport:
    size_bytes = path.stat().st_size
    sha256 = _sha256_file(path)
    ffprobe_bin = _find_bin("ffprobe", ["/opt/homebrew/bin/ffprobe", "/usr/local/bin/ffprobe"])
    if not ffprobe_bin:
        return MediaFileReport(path=str(path), size_bytes=size_bytes, sha256=sha256)

    proc = subprocess.run(
        [
            ffprobe_bin,
            "-v",
            "error",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            str(path),
        ],
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0:
        return MediaFileReport(path=str(path), size_bytes=size_bytes, sha256=sha256)

    try:
        payload = json.loads(proc.stdout)
    except json.JSONDecodeError:
        return MediaFileReport(path=str(path), size_bytes=size_bytes, sha256=sha256)

    fmt = payload.get("format") or {}
    streams = payload.get("streams") or []
    dur_raw = fmt.get("duration")
    duration_sec = round(float(dur_raw), 3) if dur_raw is not None else None

    width: int | None = None
    height: int | None = None
    fps: float | None = None
    has_audio = False

    for st in streams:
        codec_type = st.get("codec_type")
        if codec_type == "video" and width is None:
            width = st.get("width")
            height = st.get("height")
            rate = st.get("avg_frame_rate") or st.get("r_frame_rate") or ""
            if "/" in rate:
                num_s, den_s = rate.split("/", 1)
                try:
                    num, den = float(num_s), float(den_s)
                    if den > 0:
                        fps = round(num / den, 2)
                except ValueError:
                    pass
        elif codec_type == "audio":
            has_audio = True

    return MediaFileReport(
        path=str(path),
        size_bytes=size_bytes,
        sha256=sha256,
        duration_sec=duration_sec,
        width=width,
        height=height,
        fps=fps,
        has_audio=has_audio,
    )


def _curl_fetch_text(url: str, referer: str | None = None) -> tuple[str, str]:
    curl_bin = _require_bin("curl", ["/usr/bin/curl", "/opt/homebrew/bin/curl"], "Install curl.")
    marker = "\n__EFFECTIVE_URL__:"
    cmd = [curl_bin, "-sSL", "-A", UA_MOBILE]
    if referer:
        cmd.extend(["-e", referer])
    cmd.extend(["-w", f"{marker}%{{url_effective}}", url])
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=25)
    if res.returncode != 0:
        raise RuntimeError(f"curl request failed ({res.returncode}): {res.stderr.strip()}")
    out = res.stdout
    if marker in out:
        body, eff_url = out.rsplit(marker, 1)
        return body, eff_url.strip()
    return out, url


def _curl_download_file(url: str, dest: Path, referer: str | None = None) -> bool:
    curl_bin = _require_bin("curl", ["/usr/bin/curl", "/opt/homebrew/bin/curl"], "Install curl.")
    cmd = [curl_bin, "-sSL", "--fail", "-A", UA_MOBILE]
    if referer:
        cmd.extend(["-e", referer])
    cmd.extend(["-o", str(dest), url])
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
    return res.returncode == 0 and dest.exists() and dest.stat().st_size > 4096


def resolve_douyin_target(raw_url: str) -> tuple[TargetType, str]:
    """Resolve any Douyin link into `('aweme' | 'music', item_id)`."""
    for candidate_url in (raw_url, None):
        url_to_parse = candidate_url
        if url_to_parse is None:
            _, url_to_parse = _curl_fetch_text(raw_url)
        parsed = urllib.parse.urlparse(url_to_parse)
        qs = urllib.parse.parse_qs(parsed.query)
        if "modal_id" in qs and qs["modal_id"][0].isdigit():
            return "aweme", qs["modal_id"][0]
        m_music = re.search(r"/(?:share/)?music/(\d+)", parsed.path)
        if m_music:
            return "music", m_music.group(1)
        m_aweme = re.search(r"/(?:share/)?(?:video|note|slides)/(\d+)", parsed.path)
        if m_aweme:
            return "aweme", m_aweme.group(1)
    raise ValueError(f"Unable to recognize Douyin video or music ID from link: {raw_url}")


def _fetch_aweme_item(aweme_id: str) -> dict[str, Any]:
    share_url = f"{IES_ORIGIN}/share/video/{aweme_id}/"
    html_text, _ = _curl_fetch_text(share_url)
    match = re.search(r"window\._ROUTER_DATA\s*=\s*(\{.*?\})\s*</script>", html_text, re.S)
    if not match:
        raise RuntimeError(f"Unable to parse _ROUTER_DATA for Douyin item {aweme_id}.")
    router_data = json.loads(match.group(1))
    loader = router_data.get("loaderData") or {}
    for val in loader.values():
        if isinstance(val, dict) and "videoInfoRes" in val:
            items = (val.get("videoInfoRes") or {}).get("item_list") or []
            if items:
                return items[0]
    raise RuntimeError(f"Douyin item {aweme_id} returned empty item_list (deleted or private).")


def _fetch_music_bundle(music_id: str) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    ref = f"{IES_ORIGIN}/share/music/{music_id}"
    info_body, _ = _curl_fetch_text(
        f"{IES_ORIGIN}/web/api/v2/music/info/?music_id={music_id}",
        referer=ref,
    )
    list_body, _ = _curl_fetch_text(
        f"{IES_ORIGIN}/web/api/v2/music/list/aweme/?music_id={music_id}&count=20&cursor=0",
        referer=ref,
    )
    music_info = (json.loads(info_body).get("music_info") or {}) if info_body.strip().startswith("{") else {}
    aweme_list = (json.loads(list_body).get("aweme_list") or []) if list_body.strip().startswith("{") else []
    return music_info, aweme_list


def find_pure_ies_music_url(aweme_list: list[dict[str, Any]]) -> str | None:
    """Locate official unmixed `ies-music/*.mp3` CDN URL from image-post items under a music ID."""
    for item in aweme_list:
        urls = ((item.get("video") or {}).get("play_addr") or {}).get("url_list") or []
        for u in urls:
            if isinstance(u, str) and ("ies-music" in u or u.split("?")[0].endswith(".mp3")):
                return u
    return None


def extract_origin_aweme_id(music_info: dict[str, Any], aweme_list: list[dict[str, Any]]) -> str | None:
    """Resolve creator's original video ID (`extra.extract_item_id`) for a music page."""
    extra_raw = music_info.get("extra")
    if isinstance(extra_raw, str) and extra_raw.strip().startswith("{"):
        try:
            extra_obj = json.loads(extra_raw)
            extract_id = extra_obj.get("extract_item_id")
            if extract_id:
                return str(extract_id)
        except json.JSONDecodeError:
            pass
    for item in aweme_list:
        if item.get("aweme_type") != 2 and item.get("aweme_id"):
            return str(item["aweme_id"])
    if aweme_list and aweme_list[0].get("aweme_id"):
        return str(aweme_list[0]["aweme_id"])
    return None


def build_nowm_video_urls(item: dict[str, Any]) -> list[str]:
    """Upgrade `playwm` URLs to watermark-free 1080p and native-ratio `/play/` URLs."""
    raw_urls = ((item.get("video") or {}).get("play_addr") or {}).get("url_list") or []
    candidates: list[str] = []
    for u in raw_urls:
        if not isinstance(u, str):
            continue
        nowm = u.replace("/playwm/", "/play/")
        u_1080 = re.sub(r"ratio=\d+p", "ratio=1080p", nowm)
        if u_1080 not in candidates:
            candidates.append(u_1080)
        if nowm not in candidates:
            candidates.append(nowm)
    return candidates


def _extract_or_normalize_mp3(
    source_media: Path,
    mp3_dest: Path,
    *,
    target_lufs: float | None = None,
) -> Path:
    ffmpeg_bin = _require_bin(
        "ffmpeg",
        ["/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"],
        "Install ffmpeg via `brew install ffmpeg`.",
    )
    cmd = [ffmpeg_bin, "-y", "-i", str(source_media), "-vn"]
    if target_lufs is not None:
        cmd.extend(["-af", f"loudnorm=I={target_lufs:.1f}:TP=-1.5:LRA=11"])
    cmd.extend(["-acodec", "libmp3lame", "-q:a", "2", str(mp3_dest)])
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0 or not mp3_dest.exists() or mp3_dest.stat().st_size < 2048:
        raise RuntimeError(f"ffmpeg audio extraction failed: {res.stderr[-300:]}")
    return mp3_dest


def resolve_destination_dir(
    *,
    output_dir: Path | None = None,
    inbox_topic: str | None = None,
    to_bgm_library: bool = False,
    workspace_root: Path | None = None,
) -> Path:
    """Resolve destination directory following CineForge `inbox/` and `library/bgm/` conventions."""
    ws = (workspace_root or Path.cwd()).resolve()
    if output_dir is not None:
        dest = output_dir.expanduser().resolve()
    elif to_bgm_library:
        dest = ws / "library" / "bgm"
    elif inbox_topic:
        dest = ws / "inbox" / sanitize_filename(inbox_topic, max_len=40)
    elif (ws / "inbox").is_dir():
        dest = ws / "inbox" / "douyin_downloads"
    else:
        dest = Path("~/Downloads").expanduser().resolve()
    dest.mkdir(parents=True, exist_ok=True)
    return dest


def inspect_douyin_link(raw_input: str) -> DouyinInspectResult:
    """Inspect any Douyin share text or URL and return structured metadata without downloading."""
    url = extract_first_url(raw_input)
    target_type, item_id = resolve_douyin_target(url)

    if target_type == "aweme":
        item = _fetch_aweme_item(item_id)
        images = item.get("images") or []
        vid_dur = ((item.get("video") or {}).get("duration")) or None
        dur_sec = round(float(vid_dur) / 1000.0, 2) if isinstance(vid_dur, (int, float)) and vid_dur > 0 else None
        music_obj = item.get("music") or {}
        direct_music = bool((music_obj.get("play_url") or {}).get("url_list"))
        return DouyinInspectResult(
            source_url=url,
            target_type="aweme",
            item_id=item_id,
            media_kind="images" if images else "video",
            title=(item.get("desc") or f"douyin_{item_id}").strip(),
            author=((item.get("author") or {}).get("nickname") or "douyin_creator").strip(),
            duration_sec=dur_sec,
            image_count=len(images),
            has_pure_ies_music=bool(images) or direct_music,
            origin_aweme_id=item_id,
        )

    music_info, aweme_list = _fetch_music_bundle(item_id)
    pure_url = find_pure_ies_music_url(aweme_list)
    origin_id = extract_origin_aweme_id(music_info, aweme_list)
    dur_raw = music_info.get("duration")
    dur_sec = float(dur_raw) if isinstance(dur_raw, (int, float)) else None
    return DouyinInspectResult(
        source_url=url,
        target_type="music",
        item_id=item_id,
        media_kind="music",
        title=(music_info.get("title") or f"music_{item_id}").strip(),
        author=(music_info.get("author") or "douyin_musician").strip(),
        duration_sec=dur_sec,
        image_count=0,
        has_pure_ies_music=pure_url is not None,
        origin_aweme_id=origin_id,
    )


def download_douyin_media(
    raw_input: str,
    *,
    mode: DownloadMode = "both",
    output_dir: Path | None = None,
    inbox_topic: str | None = None,
    to_bgm_library: bool = False,
    filename_prefix: str | None = None,
    pure_bgm: bool = False,
    normalize_lufs: float | None = None,
    build_contact_sheet: bool = False,
    ingest_catalog: bool = False,
    project_id: str | None = None,
    workspace_root: Path | None = None,
) -> DouyinDownloadResult:
    """Download Douyin watermark-free video/images and/or MP3 audio for AI workflows."""
    url = extract_first_url(raw_input)
    target_type, item_id = resolve_douyin_target(url)
    dest_dir = resolve_destination_dir(
        output_dir=output_dir,
        inbox_topic=inbox_topic,
        to_bgm_library=to_bgm_library,
        workspace_root=workspace_root,
    )

    video_report: MediaFileReport | None = None
    audio_report: MediaFileReport | None = None
    images_dir_str: str | None = None
    image_files: list[str] = []
    contact_sheet_str: str | None = None
    audio_source_kind: Literal["ies_music_pure", "video_extracted"] | None = None

    if target_type == "aweme":
        item = _fetch_aweme_item(item_id)
        images = item.get("images") or []
        author = ((item.get("author") or {}).get("nickname") or "douyin_creator").strip()
        title = (item.get("desc") or f"douyin_{item_id}").strip()
        vid_dur = ((item.get("video") or {}).get("duration")) or None
        dur_sec = round(float(vid_dur) / 1000.0, 2) if isinstance(vid_dur, (int, float)) and vid_dur > 0 else None

        inspect_info = DouyinInspectResult(
            source_url=url,
            target_type="aweme",
            item_id=item_id,
            media_kind="images" if images else "video",
            title=title,
            author=author,
            duration_sec=dur_sec,
            image_count=len(images),
            has_pure_ies_music=bool(images),
            origin_aweme_id=item_id,
        )
        base_slug = (
            sanitize_filename(filename_prefix, 60)
            if filename_prefix
            else f"{sanitize_filename(author, 20)}_{sanitize_filename(title, 32)}_{item_id}"
        )
        referer = f"{IES_ORIGIN}/share/video/{item_id}/"
        downloaded_mp4: Path | None = None

        if mode in ("video", "both"):
            if images:
                album_dir = _unique_path(dest_dir / f"{base_slug}_images")
                album_dir.mkdir(parents=True, exist_ok=True)
                for idx, img in enumerate(images, start=1):
                    url_list = img.get("url_list") or []
                    ordered = sorted(url_list, key=lambda u: 0 if (".jpeg" in u or ".jpg" in u) else 1)
                    for img_url in ordered:
                        ext = ".jpg" if (".jpeg" in img_url or ".jpg" in img_url) else ".webp"
                        img_dest = album_dir / f"{idx:02d}{ext}"
                        if _curl_download_file(img_url, img_dest, referer=referer):
                            image_files.append(str(img_dest))
                            break
                images_dir_str = str(album_dir)
            else:
                candidates = build_nowm_video_urls(item)
                if not candidates:
                    raise RuntimeError(f"No playable video URLs found for Douyin item {item_id}.")
                mp4_dest = _unique_path(dest_dir / f"{base_slug}.mp4")
                for v_url in candidates:
                    if _curl_download_file(v_url, mp4_dest, referer=referer):
                        downloaded_mp4 = mp4_dest
                        break
                if downloaded_mp4 is None:
                    raise RuntimeError(f"All watermark-free video CDN nodes failed for {item_id}.")
                video_report = _probe_media_file(downloaded_mp4)

        if mode in ("audio", "both"):
            mp3_dest = _unique_path(dest_dir / f"{base_slug}.mp3")
            music_obj = item.get("music") or {}
            direct_urls = (music_obj.get("play_url") or {}).get("url_list") or []
            pure_saved = False

            if bool(images) or pure_bgm:
                candidate_music_urls = list(direct_urls)
                mid = str(music_obj.get("mid") or music_obj.get("id_str") or "")
                if not candidate_music_urls and mid.isdigit():
                    _, m_list = _fetch_music_bundle(mid)
                    pure_u = find_pure_ies_music_url(m_list)
                    if pure_u:
                        candidate_music_urls.append(pure_u)

                for m_url in candidate_music_urls:
                    if normalize_lufs is None:
                        if _curl_download_file(m_url, mp3_dest, referer=referer):
                            pure_saved = True
                            break
                    else:
                        with tempfile.TemporaryDirectory(prefix="cf_dy_aud_") as tmp_d:
                            raw_mp3 = Path(tmp_d) / "raw.mp3"
                            if _curl_download_file(m_url, raw_mp3, referer=referer):
                                _extract_or_normalize_mp3(raw_mp3, mp3_dest, target_lufs=normalize_lufs)
                                pure_saved = True
                                break
                if pure_saved:
                    audio_source_kind = "ies_music_pure"

            if not pure_saved:
                if downloaded_mp4 is not None and downloaded_mp4.is_file():
                    _extract_or_normalize_mp3(downloaded_mp4, mp3_dest, target_lufs=normalize_lufs)
                    audio_source_kind = "video_extracted"
                else:
                    candidates = build_nowm_video_urls(item)
                    with tempfile.TemporaryDirectory(prefix="cf_dy_vid_") as tmp_d:
                        tmp_mp4 = Path(tmp_d) / "stream.mp4"
                        ok = any(_curl_download_file(u, tmp_mp4, referer=referer) for u in candidates)
                        if not ok:
                            raise RuntimeError(f"Unable to fetch stream to extract audio for {item_id}.")
                        _extract_or_normalize_mp3(tmp_mp4, mp3_dest, target_lufs=normalize_lufs)
                        audio_source_kind = "video_extracted"

            audio_report = _probe_media_file(mp3_dest)

    else:
        # target_type == "music"
        music_info, aweme_list = _fetch_music_bundle(item_id)
        title = (music_info.get("title") or f"music_{item_id}").strip()
        author = (music_info.get("author") or "douyin_musician").strip()
        pure_url = find_pure_ies_music_url(aweme_list)
        origin_id = extract_origin_aweme_id(music_info, aweme_list)
        dur_raw = music_info.get("duration")
        dur_sec = float(dur_raw) if isinstance(dur_raw, (int, float)) else None

        inspect_info = DouyinInspectResult(
            source_url=url,
            target_type="music",
            item_id=item_id,
            media_kind="music",
            title=title,
            author=author,
            duration_sec=dur_sec,
            image_count=0,
            has_pure_ies_music=pure_url is not None,
            origin_aweme_id=origin_id,
        )
        base_slug = (
            sanitize_filename(filename_prefix, 60)
            if filename_prefix
            else f"{sanitize_filename(author, 20)}_{sanitize_filename(title, 32)}_{item_id}"
        )
        referer = f"{IES_ORIGIN}/share/music/{item_id}"
        downloaded_mp4 = None

        if mode in ("video", "both"):
            if not origin_id:
                raise RuntimeError(f"Music page {item_id} has no associated public origin video.")
            origin_item = _fetch_aweme_item(origin_id)
            candidates = build_nowm_video_urls(origin_item)
            if not candidates:
                raise RuntimeError(f"Origin video {origin_id} has no playable video URLs.")
            mp4_dest = _unique_path(dest_dir / f"{base_slug}.mp4")
            for v_url in candidates:
                if _curl_download_file(v_url, mp4_dest, referer=f"{IES_ORIGIN}/share/video/{origin_id}/"):
                    downloaded_mp4 = mp4_dest
                    break
            if downloaded_mp4 is None:
                raise RuntimeError(f"Failed to download origin video {origin_id} for music {item_id}.")
            video_report = _probe_media_file(downloaded_mp4)

        if mode in ("audio", "both"):
            mp3_dest = _unique_path(dest_dir / f"{base_slug}.mp3")
            saved_pure = False
            if pure_url:
                if normalize_lufs is None:
                    saved_pure = _curl_download_file(pure_url, mp3_dest, referer=referer)
                else:
                    with tempfile.TemporaryDirectory(prefix="cf_dy_mus_") as tmp_d:
                        raw_mp3 = Path(tmp_d) / "raw.mp3"
                        if _curl_download_file(pure_url, raw_mp3, referer=referer):
                            _extract_or_normalize_mp3(raw_mp3, mp3_dest, target_lufs=normalize_lufs)
                            saved_pure = True

            if saved_pure:
                audio_source_kind = "ies_music_pure"
            elif downloaded_mp4 is not None and downloaded_mp4.is_file():
                _extract_or_normalize_mp3(downloaded_mp4, mp3_dest, target_lufs=normalize_lufs)
                audio_source_kind = "video_extracted"
            elif origin_id:
                origin_item = _fetch_aweme_item(origin_id)
                candidates = build_nowm_video_urls(origin_item)
                with tempfile.TemporaryDirectory(prefix="cf_dy_orig_") as tmp_d:
                    tmp_mp4 = Path(tmp_d) / "stream.mp4"
                    ok = any(
                        _curl_download_file(u, tmp_mp4, referer=f"{IES_ORIGIN}/share/video/{origin_id}/")
                        for u in candidates
                    )
                    if not ok:
                        raise RuntimeError(f"Failed to fetch audio fallback from origin video {origin_id}.")
                    _extract_or_normalize_mp3(tmp_mp4, mp3_dest, target_lufs=normalize_lufs)
                    audio_source_kind = "video_extracted"
            else:
                raise RuntimeError(f"No audio stream available for Douyin music {item_id}.")

            audio_report = _probe_media_file(mp3_dest)

    # Context-safe JPEG contact sheet for AI visual inspection (obeys media-context-hygiene.md)
    if build_contact_sheet and video_report is not None:
        from cineforge.workflows.media_proxy import make_contact_sheet

        v_path = Path(video_report.path)
        sheet_path = v_path.with_name(f"{v_path.stem}_sheet.jpg")
        # Ensure Homebrew ffmpeg/ffprobe are on PATH when called from GUI sandboxes
        os.environ["PATH"] = f"/opt/homebrew/bin:/usr/local/bin:{os.environ.get('PATH', '')}"
        make_contact_sheet(v_path, sheet_path)
        contact_sheet_str = str(sheet_path)

    # Optional LocalCAS + SQLite catalog ingestion
    if ingest_catalog:
        from cineforge.assets.registry import AssetRegistry

        registry = AssetRegistry()
        if video_report is not None:
            rec = registry.ingest_asset(
                Path(video_report.path),
                kind="video_clip",
                title=inspect_info.title[:80],
                project_id=project_id,
                source_provider="douyin",
                sync_tier="warm",
            )
            video_report.catalog_asset_id = rec["asset_id"]
        if audio_report is not None:
            rec = registry.ingest_asset(
                Path(audio_report.path),
                kind="voice",
                title=f"{inspect_info.title[:70]} (audio)",
                project_id=project_id,
                source_provider="douyin",
                sync_tier="warm",
            )
            audio_report.catalog_asset_id = rec["asset_id"]

    return DouyinDownloadResult(
        info=inspect_info,
        mode=mode,
        output_dir=str(dest_dir),
        video=video_report,
        audio=audio_report,
        images_dir=images_dir_str,
        image_files=image_files,
        contact_sheet_jpg=contact_sheet_str,
        audio_source_kind=audio_source_kind,
        normalized_lufs=normalize_lufs,
    )


def _build_cli_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="cineforge.workflows.douyin_downloader",
        description="CineForge Douyin watermark-free video & original-sound downloader.",
    )
    parser.add_argument("link", help="Douyin share text or URL.")
    parser.add_argument("-m", "--mode", choices=["video", "audio", "both"], default="both")
    parser.add_argument("-o", "--out-dir", type=Path, default=None)
    parser.add_argument("--inbox", default=None, help="Save under inbox/<topic>/.")
    parser.add_argument("--to-bgm", action="store_true", help="Save under library/bgm/.")
    parser.add_argument("--name", default=None, help="Custom output filename prefix.")
    parser.add_argument("--pure-bgm", action="store_true", help="Prefer unmixed ies-music BGM when extracting audio.")
    parser.add_argument("--lufs", type=float, default=None, help="Optional target loudness in LUFS (e.g. -14).")
    parser.add_argument("--sheet", action="store_true", help="Generate a 3x2 JPEG contact sheet for context-safe AI review.")
    parser.add_argument("--ingest", action="store_true", help="Ingest downloaded media into LocalCAS + catalog.db.")
    parser.add_argument("--project", default=None, help="Optional project_id when --ingest is set.")
    parser.add_argument("--inspect-only", action="store_true", help="Inspect link metadata without downloading.")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = _build_cli_parser().parse_args(argv)
    if args.inspect_only:
        res = inspect_douyin_link(args.link)
        print(json.dumps(res.to_dict(), ensure_ascii=False, indent=2))
        return 0

    dl = download_douyin_media(
        args.link,
        mode=args.mode,
        output_dir=args.out_dir,
        inbox_topic=args.inbox,
        to_bgm_library=args.to_bgm,
        filename_prefix=args.name,
        pure_bgm=args.pure_bgm,
        normalize_lufs=args.lufs,
        build_contact_sheet=args.sheet,
        ingest_catalog=args.ingest,
        project_id=args.project,
    )
    print(json.dumps(dl.to_dict(), ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
