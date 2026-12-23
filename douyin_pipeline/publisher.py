#!/usr/bin/env python3
"""Daily Douyin image-post publisher using Playwright persistent Chrome context.

Supports:
  - Single-image posts: queue/001_foo.jpg + queue/001_foo.json
  - Multi-image posts:  queue/001_foo/ (multiple images + meta.json)
  - Optional background music via meta.json "music" field ("auto" or keyword)
  - Real local Google Chrome + headed mode by default to avoid headless fingerprint kicks
  - Switching Douyin accounts via `login --reset` or `switch-account`

Usage:
    .venv/bin/python douyin_pipeline/publisher.py login
    .venv/bin/python douyin_pipeline/publisher.py switch-account
    .venv/bin/python douyin_pipeline/publisher.py status
    .venv/bin/python douyin_pipeline/publisher.py publish --dry-run
    .venv/bin/python douyin_pipeline/publisher.py publish
    .venv/bin/python douyin_pipeline/publisher.py install-launchd
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import plistlib
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BASE_DIR.parent
QUEUE_DIR = BASE_DIR / "queue"
PUBLISHED_DIR = BASE_DIR / "published"
LOGS_DIR = BASE_DIR / "logs"
HISTORY_FILE = BASE_DIR / "history.json"

PROFILE_DIR = Path.home() / ".douyin_playwright_profile"
STORAGE_STATE_FILE = BASE_DIR / ".douyin_storage_state.json"

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}
VIDEO_EXTS = {".mp4", ".mov", ".m4v"}
CREATOR_HOME = "https://creator.douyin.com/"
CREATOR_UPLOAD_IMAGE = "https://creator.douyin.com/creator-micro/content/upload?default-tab=3"
CREATOR_UPLOAD_VIDEO = "https://creator.douyin.com/creator-micro/content/upload"
LAUNCHD_LABEL = "com.cineforge.douyin-daily"


def get_profile_dir() -> Path:
    return PROFILE_DIR


def ensure_dirs() -> None:
    QUEUE_DIR.mkdir(parents=True, exist_ok=True)
    PUBLISHED_DIR.mkdir(parents=True, exist_ok=True)
    LOGS_DIR.mkdir(parents=True, exist_ok=True)
    get_profile_dir().mkdir(parents=True, exist_ok=True)


def log(msg: str) -> None:
    ensure_dirs()
    ts = dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    line = f"[{ts}] {msg}"
    print(line, flush=True)
    log_file = LOGS_DIR / f"{dt.datetime.now().strftime('%Y-%m-%d')}.log"
    with log_file.open("a", encoding="utf-8") as f:
        f.write(line + "\n")


def _notify_macos(title: str, message: str) -> None:
    """Best-effort macOS desktop notification when background job needs attention."""
    try:
        safe_title = title.replace('"', '\\"')
        safe_msg = message.replace('"', '\\"')
        subprocess.run(
            [
                "osascript",
                "-e",
                f'display notification "{safe_msg}" with title "{safe_title}"',
            ],
            check=False,
            timeout=5,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    except Exception:
        pass


def _send_alert(title: str, message: str) -> None:
    """Send macOS notification and optional webhook alert (Feishu/Lark or generic JSON)."""
    _notify_macos(title, message)
    webhook_url = os.environ.get("DOUYIN_ALERT_WEBHOOK_URL", "").strip()
    if not webhook_url:
        return
    try:
        low_url = webhook_url.lower()
        if "feishu" in low_url or "lark" in low_url:
            payload = {"msg_type": "text", "content": {"text": f"{title}\n{message}"}}
        else:
            payload = {"title": title, "message": message}
        req = urllib.request.Request(
            webhook_url,
            data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
            headers={"Content-Type": "application/json; charset=utf-8"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=8):
            pass
    except Exception as exc:
        log(f"警告: Webhook 告警发送失败: {exc}")


def _cleanup_stale_profile_locks(profile_dir: Path) -> None:
    """Remove stale Chromium SingletonLock if a previous process exited abruptly."""
    lock_path = profile_dir / "SingletonLock"
    if not lock_path.is_symlink() and not lock_path.exists():
        return
    try:
        target = os.readlink(lock_path)
        # Format on macOS is "<hostname>-<pid>"
        pid_str = target.rsplit("-", 1)[-1]
        pid = int(pid_str)
        os.kill(pid, 0)
    except ProcessLookupError:
        for name in ("SingletonLock", "SingletonCookie", "SingletonSocket"):
            p = profile_dir / name
            try:
                if p.is_symlink() or p.exists():
                    p.unlink()
            except Exception:
                pass
        log(f"已清理上次异常退出残留的浏览器锁: {profile_dir}")
    except Exception:
        pass



def _save_storage_state(ctx: Any) -> None:
    """Persist full browser storage state (including session-only cookies) to disk."""
    try:
        ctx.storage_state(path=str(STORAGE_STATE_FILE))
        try:
            os.chmod(STORAGE_STATE_FILE, 0o600)
        except Exception:
            pass
        cookies = ctx.cookies()
        dy_cookies = [c for c in cookies if "douyin.com" in str(c.get("domain", ""))]
        has_sid = any(c.get("name") in {"sessionid", "sessionid_ss"} and c.get("value") for c in dy_cookies)
        log(f"已同步保存 Cookie 快照 ({len(dy_cookies)} 条 douyin.com Cookie, sessionid={'有' if has_sid else '无'})")
    except Exception as exc:
        log(f"警告: 保存 Cookie 快照失败: {exc}")


def _restore_storage_state(ctx: Any) -> None:
    """Restore saved douyin.com cookies (especially session-only cookies) before navigation."""
    if not STORAGE_STATE_FILE.exists():
        return
    try:
        data = json.loads(STORAGE_STATE_FILE.read_text(encoding="utf-8"))
        saved_cookies = data.get("cookies", [])
        existing = {(c.get("name"), c.get("domain"), c.get("path")) for c in ctx.cookies()}
        to_add = []
        for c in saved_cookies:
            domain = str(c.get("domain", ""))
            if "douyin" not in domain and "bytedance" not in domain:
                continue
            key = (c.get("name"), domain, c.get("path"))
            if key not in existing or c.get("expires", 0) in (-1, None):
                to_add.append(c)
        if to_add:
            ctx.add_cookies(to_add)
            log(f"已从快照恢复 {len(to_add)} 条登录 Cookie")
    except Exception as exc:
        log(f"提示: 恢复 Cookie 快照时跳过异常: {exc}")


def _launch_browser_context(playwright: Any, headless: bool = False) -> tuple[Any, Path]:
    """Launch persistent Chromium context in headed mode matching the proven login fingerprint."""
    profile_dir = get_profile_dir()
    profile_dir.mkdir(parents=True, exist_ok=True)
    _cleanup_stale_profile_locks(profile_dir)

    ctx = playwright.chromium.launch_persistent_context(
        user_data_dir=str(profile_dir),
        headless=headless,
        viewport={"width": 1280, "height": 900},
        locale="zh-CN",
        args=["--disable-blink-features=AutomationControlled"],
    )
    return ctx, profile_dir


def _is_login_page(page: Any) -> bool:
    current_url = page.url or ""
    if "login" in current_url or "passport" in current_url:
        return True
    try:
        for login_marker in ("扫码登录", "验证码登录", "我是MCN机构"):
            loc = page.get_by_text(login_marker, exact=True)
            if loc.count() > 0 and loc.first.is_visible():
                return True
    except Exception:
        pass

    return False


def _is_creator_logged_in(ctx: Any, page: Any) -> bool:
    current_url = page.url or ""
    # Unlogged users stay on root landing page; logged-in workspace is always under /creator-micro/
    if "/creator-micro/" not in current_url or _is_login_page(page):
        return False
    try:
        cookies = ctx.cookies()
        has_session = any(
            c.get("name") in {"sessionid", "sessionid_ss"}
            and bool(c.get("value"))
            and "douyin.com" in str(c.get("domain", ""))
            for c in cookies
        )
    except Exception:
        has_session = False
    if not has_session:
        return False

    try:
        if page.locator("input[type='file']").count() > 0:
            return True
        nav = page.get_by_text("内容管理", exact=True)
        if nav.count() > 0 and nav.first.is_visible():
            return True
    except Exception:
        pass


    return False


def _goto_resilient(page: Any, url: str, timeout_ms: int = 35_000) -> None:
    from playwright.sync_api import TimeoutError as PlaywrightTimeoutError

    try:
        page.goto(url, wait_until="domcontentloaded", timeout=timeout_ms)
    except PlaywrightTimeoutError:
        log(f"页面 domcontentloaded 等待超时，改用 commit 模式重试: {url}")
        page.goto(url, wait_until="commit", timeout=30_000)
        page.wait_for_timeout(4_000)


def load_history() -> list[dict[str, Any]]:
    if not HISTORY_FILE.exists():
        return []
    try:
        return json.loads(HISTORY_FILE.read_text(encoding="utf-8"))
    except Exception:
        return []


def save_history(items: list[dict[str, Any]]) -> None:
    HISTORY_FILE.write_text(
        json.dumps(items, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def discover_queue_items() -> list[dict[str, Any]]:
    """Discover both single-image pairs and multi-image folders in queue/, sorted by name."""
    ensure_dirs()
    items: list[dict[str, Any]] = []

    for entry in sorted(QUEUE_DIR.iterdir(), key=lambda p: p.name):
        if entry.is_dir():
            meta_path = entry / "meta.json"
            if not meta_path.exists():
                continue
            raw_meta = {}
            try:
                raw_meta = json.loads(meta_path.read_text(encoding="utf-8"))
            except Exception:
                pass
            videos = sorted(
                p for p in entry.iterdir()
                if p.is_file() and p.suffix.lower() in VIDEO_EXTS
            )
            if videos or raw_meta.get("type") == "video":
                if not videos:
                    continue
                cover_name = str(raw_meta.get("cover") or "").strip()
                cover_path = (entry / cover_name) if cover_name and (entry / cover_name).is_file() else None
                items.append({
                    "kind": "video",
                    "name": entry.name,
                    "root": entry,
                    "meta_path": meta_path,
                    "video": videos[0],
                    "cover": cover_path,
                    "images": [],
                })
                continue
            images = sorted(
                p for p in entry.iterdir()
                if p.is_file() and p.suffix.lower() in IMAGE_EXTS
            )
            if images:
                items.append({
                    "kind": "folder",
                    "name": entry.name,
                    "root": entry,
                    "meta_path": meta_path,
                    "images": images,
                })
        elif entry.is_file() and entry.suffix.lower() == ".json":
            stem = entry.stem
            img_path = None
            for ext in IMAGE_EXTS:
                candidate = QUEUE_DIR / f"{stem}{ext}"
                if candidate.exists():
                    img_path = candidate
                    break
            if img_path is not None:
                items.append({
                    "kind": "single",
                    "name": stem,
                    "root": img_path,
                    "meta_path": entry,
                    "images": [img_path],
                })

    return items


def load_meta(meta_path: Path) -> dict[str, Any]:
    data = json.loads(meta_path.read_text(encoding="utf-8"))
    title = str(data.get("title", "")).strip()
    caption = str(data.get("caption", "")).strip()
    tags = data.get("tags", [])
    if isinstance(tags, str):
        tags = [t.strip() for t in tags.split() if t.strip()]
    normalized_tags = [t if t.startswith("#") else f"#{t}" for t in tags]
    ai_generated = bool(data.get("ai_generated", True))

    raw_music = data.get("music", "")
    if isinstance(raw_music, bool):
        music = "auto" if raw_music else ""
    else:
        music = str(raw_music).strip()

    return {
        "title": title,
        "caption": caption,
        "tags": normalized_tags,
        "ai_generated": ai_generated,
        "music": music,
        "raw": data,
    }


def cmd_status(_args: argparse.Namespace) -> int:
    items = discover_queue_items()
    history = load_history()
    profile_dir = get_profile_dir()
    browser_label = "Playwright Chromium (统一有头模式)"
    print(f"队列待发数量: {len(items)}")
    print(f"历史已发数量: {len(history)}")
    print(f"运行浏览器:   {browser_label}")
    print(f"登录态目录:   {profile_dir} ({'已存在' if profile_dir.exists() else '未初始化'})")
    if items:
        item = items[0]
        meta = load_meta(item["meta_path"])
        print("\n下一条待发内容:")
        if item["kind"] == "video":
            cover_label = item["cover"].name if item.get("cover") else "自动首帧"
            print(f"  类型: 视频 | 名称: {item['name']}")
            print(f"  视频: {item['video'].name} | 封面: {cover_label}")
        else:
            img_names = ", ".join(p.name for p in item["images"])
            mode = f"多图 ({len(item['images'])}张)" if item["kind"] == "folder" else "单图"
            print(f"  类型: {mode} | 名称: {item['name']}")
            print(f"  图片: {img_names}")
        print(f"  标题: {meta['title']}")
        print(f"  文案: {meta['caption']}")
        print(f"  话题: {' '.join(meta['tags'])}")
        print(f"  音乐: {meta['music'] or '不配音乐'}")
        print(f"  AI声明: {'开启' if meta['ai_generated'] else '关闭'}")
    else:
        print("\n队列为空，请先往 queue/ 补充图片和 .json 文件。")
    return 0


def _do_login(reset: bool = False) -> int:
    from playwright.sync_api import sync_playwright

    target_profile = get_profile_dir()
    if reset and target_profile.exists():
        log(f"正在清空旧账号登录态: {target_profile}")
        shutil.rmtree(target_profile)
    if reset and STORAGE_STATE_FILE.exists():
        STORAGE_STATE_FILE.unlink()

    ensure_dirs()
    browser_name = "Chromium"
    log(f"启动 {browser_name}，请在打开的窗口中扫码登录抖音创作者中心（登录成功后将自动保存并关闭，无需手动按回车）...")
    with sync_playwright() as p:
        ctx, profile_dir = _launch_browser_context(p, headless=False)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        try:
            _goto_resilient(page, CREATOR_UPLOAD_IMAGE)
            page.wait_for_timeout(3_000)
            deadline = time.monotonic() + 300  # 最多等待 5 分钟扫码
            logged_in = False
            consecutive_ok = 0
            while time.monotonic() < deadline:
                if page.is_closed():
                    log("警告: 浏览器窗口被提前手动关闭。")
                    return 1
                if _is_creator_logged_in(ctx, page):
                    consecutive_ok += 1
                    if consecutive_ok >= 3:
                        logged_in = True
                        break
                else:
                    consecutive_ok = 0
                page.wait_for_timeout(1_000)

            if not logged_in:
                log("错误: 等待扫码登录超时（5 分钟），请重试。")
                return 2

            log("已确认创作者中心登录成功（sessionid 已就绪），正在保存登录态...")
            if "/content/upload" not in (page.url or ""):
                try:
                    _goto_resilient(page, CREATOR_UPLOAD_IMAGE, timeout_ms=25_000)
                except Exception:
                    pass
            page.wait_for_timeout(3_000)
            _save_storage_state(ctx)
        finally:
            try:
                ctx.close()
            except Exception:
                pass

    log(f"新登录态已完整保存到 {profile_dir}")
    return 0


def cmd_login(args: argparse.Namespace) -> int:
    return _do_login(reset=bool(args.reset))


def cmd_switch_account(_args: argparse.Namespace) -> int:
    return _do_login(reset=True)


def _screenshot(page: Any, name: str) -> Path:
    ensure_dirs()
    ts = dt.datetime.now().strftime("%Y%m%d_%H%M%S")
    out = LOGS_DIR / f"{ts}_{name}.png"
    try:
        page.screenshot(path=str(out), full_page=True)
        log(f"已保存截图: {out}")
    except Exception as exc:
        log(f"截图失败: {exc}")
    return out


def _archive_item(item: dict[str, Any], meta: dict[str, Any]) -> None:
    PUBLISHED_DIR.mkdir(parents=True, exist_ok=True)
    ts_prefix = dt.datetime.now().strftime("%Y%m%d_%H%M%S")

    if item["kind"] in ("folder", "video"):
        dest_dir = PUBLISHED_DIR / f"{ts_prefix}_{item['name']}"
        shutil.move(str(item["root"]), str(dest_dir))
        archived_ref = dest_dir.name
    else:
        meta_path: Path = item["meta_path"]
        img_path: Path = item["images"][0]
        dest_meta = PUBLISHED_DIR / f"{ts_prefix}_{meta_path.name}"
        dest_img = PUBLISHED_DIR / f"{ts_prefix}_{img_path.name}"
        shutil.move(str(meta_path), str(dest_meta))
        shutil.move(str(img_path), str(dest_img))
        archived_ref = dest_img.name

    history = load_history()
    record: dict[str, Any] = {
        "published_at": dt.datetime.now().isoformat(timespec="seconds"),
        "kind": item["kind"],
        "name": item["name"],
        "image_count": len(item["images"]),
        "title": meta["title"],
        "caption": meta["caption"],
        "tags": meta["tags"],
        "music": meta["music"],
        "source_images": [p.name for p in item["images"]],
        "archived_ref": archived_ref,
    }
    if item["kind"] == "video":
        record["video"] = item["video"].name
    history.append(record)
    save_history(history)


def _try_click_ai_declaration(page: Any) -> bool:
    """Best-effort selection of Douyin's AI-generated content declaration."""
    triggers = ["请选择自主声明", "自主声明", "添加声明"]
    opened = False
    for label in triggers:
        loc = page.get_by_text(label, exact=False)
        if loc.count() > 0:
            try:
                loc.first.scroll_into_view_if_needed(timeout=3_000)
                loc.first.click(timeout=3_000)
                page.wait_for_timeout(1_000)
                opened = True
                break
            except Exception:
                continue
    if not opened:
        return False

    try:
        page.get_by_text("对作品内容添加声明", exact=False).first.wait_for(
            state="visible", timeout=5_000
        )
    except Exception:
        pass


    option_locators = [
        page.locator("label:has-text('内容由AI生成')"),
        page.locator("[role='radio']:has-text('内容由AI生成')"),
        page.get_by_text("内容由AI生成", exact=True),
        page.get_by_text("内容由AI生成", exact=False),
    ]
    selected = False
    for loc in option_locators:
        if loc.count() > 0:
            try:
                loc.last.click(timeout=3_000, force=True)
                page.wait_for_timeout(600)
                selected = True
                break
            except Exception:
                continue

    if selected:
        for confirm_label in ["确定", "保存", "完成"]:
            btn = page.get_by_role("button", name=confirm_label, exact=True)
            if btn.count() > 0:
                try:
                    btn.last.click(timeout=3_000)
                    page.wait_for_timeout(600)
                    log("已勾选 AI 自主声明并点击确定")
                    return True
                except Exception:
                    continue
        log("已点击「内容由AI生成」，但未能自动点中「确定」按钮")
        return False

    cancel_btn = page.get_by_role("button", name="取消", exact=True)
    if cancel_btn.count() > 0:
        try:
            cancel_btn.last.click(timeout=2_000)
        except Exception:
            page.keyboard.press("Escape")
    else:
        page.keyboard.press("Escape")
    return False


def _try_select_music(page: Any, music_query: str) -> bool:
    """Best-effort selection of background music in Douyin Creator Center."""
    if not music_query:
        return False

    try:
        matches = page.evaluate("""() => {
            const out = [];
            for (const el of document.querySelectorAll('button, div, span, a')) {
                const t = (el.innerText || '').trim();
                if ((t === '选择音乐' || t === '点击添加合适作品风格音乐') && el.children.length <= 2) {
                    const r = el.getBoundingClientRect();
                    out.push({tag: el.tagName, text: t, cls: (el.className || '').toString().slice(0, 80), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height)});
                }
            }
            return out;
        }""")
        log(f"音乐入口DOM匹配: {json.dumps(matches, ensure_ascii=False)}")
    except Exception as exc:
        log(f"音乐DOM诊断失败: {exc}")

    opened = False
    try:
        btns = page.get_by_text("选择音乐", exact=True)
        count = btns.count()
        if count > 0:
            best_idx = 0
            best_x = -1.0
            for i in range(count):
                box = btns.nth(i).bounding_box()
                if box and box["x"] > best_x:
                    best_x = box["x"]
                    best_idx = i
            target = btns.nth(best_idx)
            target.scroll_into_view_if_needed(timeout=3_000)
            page.wait_for_timeout(400)
            target.click(timeout=3_000, force=True)
            page.wait_for_timeout(2_500)
            opened = True
            log(f"已点击最右侧「选择音乐」按钮 (index={best_idx}, x={int(best_x)})")
    except Exception as exc:
        log(f"点击右侧「选择音乐」异常: {exc}")

    if not opened:
        hint = page.get_by_text("点击添加合适作品风格音乐", exact=False)
        if hint.count() > 0:
            try:
                hint.first.scroll_into_view_if_needed(timeout=3_000)
                hint.first.click(timeout=3_000, force=True)
                page.wait_for_timeout(2_500)
                opened = True
                log("已点击「点击添加合适作品风格音乐」")
            except Exception:
                pass
    if not opened:
        log("提示: 未找到「选择音乐」入口，跳过配乐。")
        return False

    _screenshot(page, "music_panel_debug")

    if music_query.lower() != "auto":
        search_selectors = [
            "input[placeholder*='搜索音乐']",
            "input[placeholder*='搜索歌名']",
            "input[placeholder*='搜索']",
        ]
        searched = False
        for sel in search_selectors:
            s_loc = page.locator(sel)
            if s_loc.count() > 0:
                try:
                    s_loc.last.click(timeout=3_000)
                    s_loc.last.fill(music_query, timeout=5_000)
                    page.keyboard.press("Enter")
                    page.wait_for_timeout(2_500)
                    searched = True
                    log(f"已搜索背景音乐: {music_query}")
                    break
                except Exception:
                    continue
        if not searched:
            log("提示: 未找到音乐搜索框，改为尝试选用当前推荐音乐。")

    for row_sel in [
        "[class*='music-item']",
        "[class*='musicItem']",
        "[class*='song-item']",
        "[class*='audio-item']",
    ]:
        rows = page.locator(row_sel)
        if rows.count() > 0:
            try:
                rows.first.hover(timeout=2_000)
                page.wait_for_timeout(400)
                break
            except Exception:
                continue

    use_buttons = [
        page.get_by_role("button", name="使用", exact=True),
        page.get_by_role("button", name="应用", exact=True),
        page.get_by_role("button", name="使用音乐", exact=True),
        page.get_by_text("使用", exact=True),
        page.get_by_text("应用", exact=True),
        page.get_by_text("使用音乐", exact=True),
    ]
    for btn_loc in use_buttons:
        if btn_loc.count() > 0:
            try:
                btn_loc.first.click(timeout=3_000, force=True)
                page.wait_for_timeout(1_200)
                log(f"已选择背景音乐（{music_query}）")
                return True
            except Exception:
                continue

    log("提示: 音乐面板已打开，但未自动点中「使用」按钮，已保存 music_panel_debug 截图，关闭面板继续。")
    page.keyboard.press("Escape")
    page.wait_for_timeout(500)
    return False


def _publish_once(item: dict[str, Any], meta: dict[str, Any], args: argparse.Namespace) -> int:
    from playwright.sync_api import TimeoutError as PlaywrightTimeoutError
    from playwright.sync_api import sync_playwright

    is_video = item["kind"] == "video"
    upload_url = CREATOR_UPLOAD_VIDEO if is_video else CREATOR_UPLOAD_IMAGE
    media_paths = [str(item["video"])] if is_video else [str(p) for p in item["images"]]
    tab_label = "发布视频" if is_video else "发布图文"

    # Default to headed mode so Chrome fingerprint matches `login` 100%
    headless = bool(getattr(args, "headless", False))
    mode_str = "无头模式" if headless else "有头 Chrome 模式"
    label_desc = item["video"].name if is_video else f"{len(media_paths)}张"
    log(f"准备发布 [{item['kind']}] ({label_desc}, {mode_str}): {item['name']} | 标题: {meta['title']}")

    with sync_playwright() as p:
        ctx, _ = _launch_browser_context(p, headless=headless)
        _restore_storage_state(ctx)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        try:
            upload_ready = False
            for attempt in range(1, 4):
                if attempt == 1:
                    _goto_resilient(page, upload_url, timeout_ms=35_000)
                else:
                    log(f"上传页面疑似白屏或未渲染完成（URL: {page.url}），第 {attempt}/3 次重新加载...")
                    try:
                        page.reload(wait_until="domcontentloaded", timeout=30_000)
                    except Exception:
                        _goto_resilient(page, upload_url, timeout_ms=35_000)

                # Wait up to 20s for either login prompt or upload input to appear
                ready_deadline = time.monotonic() + 20
                while time.monotonic() < ready_deadline:
                    if _is_login_page(page):
                        break
                    if (
                        page.locator("input[type='file']").count() > 0
                        or page.get_by_text(tab_label, exact=True).count() > 0
                    ):
                        upload_ready = True
                        break
                    page.wait_for_timeout(1_000)

                if _is_login_page(page) or upload_ready:
                    break

            if _is_login_page(page):
                if not headless and sys.stdin.isatty():
                    log("检测到需要扫码登录，窗口保持打开（最多等待 3 分钟），扫码后将自动保存登录态并继续发布...")
                    login_deadline = time.monotonic() + 180
                    ok_streak = 0
                    while time.monotonic() < login_deadline:
                        if page.is_closed():
                            log("警告: 浏览器窗口被提前关闭。")
                            return 2
                        if _is_creator_logged_in(ctx, page):
                            ok_streak += 1
                            if ok_streak >= 2:
                                break
                        else:
                            ok_streak = 0
                        page.wait_for_timeout(1_000)
                    if not _is_creator_logged_in(ctx, page):
                        _screenshot(page, "login_expired")
                        log("错误: 等待扫码超时，未发布。")
                        _send_alert("抖音发布需要重新登录", "等待扫码超时，请重新运行 publisher.py login。")
                        return 2
                    _save_storage_state(ctx)
                    if "/content/upload" not in (page.url or ""):
                        _goto_resilient(page, upload_url, timeout_ms=30_000)
                        page.wait_for_timeout(3_000)
                else:
                    _screenshot(page, "login_expired")
                    log("错误: 登录态已过期，请先运行 `.venv/bin/python douyin_pipeline/publisher.py login` 重新扫码登录。")
                    _send_alert(
                        "咕咕嘎嘎抖音发布需要重新登录",
                        "抖音创作者中心登录态已过期，请运行 publisher.py login 扫码。",
                    )
                    return 2
            else:
                # Refresh snapshot on valid session to extend lifetime
                _save_storage_state(ctx)

            tab_btn = page.get_by_text(tab_label, exact=True)
            if tab_btn.count() > 0:
                try:
                    tab_btn.first.click(timeout=5_000)
                    page.wait_for_timeout(1_500)
                except Exception:
                    pass

            # Upload video or images
            file_input = page.locator("input[type='file']").first
            file_input.set_input_files(media_paths, timeout=60_000 if is_video else 30_000)
            wait_ms = 10_000 if is_video else (4_000 + len(media_paths) * 1_500)
            log(f"已上传 {label_desc}，等待 {wait_ms // 1000} 秒加载表单...")
            page.wait_for_timeout(wait_ms)

            # Fill title
            title_selectors = [
                "input[placeholder*='作品标题']",
                "input[placeholder*='标题']",
                "input[type='text']",
            ]
            title_filled = False
            for sel in title_selectors:
                loc = page.locator(sel)
                if loc.count() > 0:
                    try:
                        loc.first.click(timeout=3_000)
                        loc.first.fill(meta["title"][:20], timeout=5_000)
                        title_filled = True
                        log("已填写标题")
                        break
                    except Exception:
                        continue
            if not title_filled:
                log("警告: 未自动定位到标题输入框，请查看截图排查。")

            # Fill caption & hashtags
            body_text = meta["caption"]
            if meta["tags"]:
                body_text = f"{body_text} {' '.join(meta['tags'])}".strip()

            editor_selectors = [
                "[contenteditable='true']",
                "div[data-placeholder*='描述']",
                "div[data-placeholder*='作品']",
            ]
            body_filled = False
            for sel in editor_selectors:
                loc = page.locator(sel)
                if loc.count() > 0:
                    try:
                        loc.first.click(timeout=3_000)
                        page.keyboard.type(body_text, delay=20)
                        page.wait_for_timeout(400)
                        page.keyboard.press("Escape")
                        page.wait_for_timeout(300)
                        try:
                            page.get_by_text("基础信息", exact=False).first.click(timeout=2_000)
                        except Exception:
                            pass
                        page.wait_for_timeout(300)
                        body_filled = True
                        log("已填写正文与话题")
                        break
                    except Exception:
                        continue
            if not body_filled:
                log("警告: 未自动定位到正文编辑框，请查看截图排查。")

            # Optional AI declaration
            if meta["ai_generated"]:
                if not _try_click_ai_declaration(page):
                    log("提示: 未自动勾选「内容由AI生成」，可按需手动在网页端补选。")

            # Optional background music
            if meta["music"]:
                _try_select_music(page, meta["music"])

            page.wait_for_timeout(2_000)

            if args.dry_run:
                _screenshot(page, "dry_run_preview")
                log("Dry-run 模式：已完成填表并截图，未点击「发布」。")
                return 0

            publish_btn = page.get_by_role("button", name="发布", exact=True)
            if publish_btn.count() == 0:
                publish_btn = page.locator("button:has-text('发布')")
            if publish_btn.count() == 0:
                _screenshot(page, "publish_button_not_found")
                log("错误: 未找到「发布」按钮，已保存截图，未归档。")
                return 3

            publish_btn.last.click(timeout=10_000)
            log("已点击「发布」，等待平台响应...")
            page.wait_for_timeout(8_000)

            _screenshot(page, "after_publish")
            _archive_item(item, meta)
            log(f"发布流程完成并已归档: {item['name']}")
            return 0

        except PlaywrightTimeoutError as exc:
            _screenshot(page, "timeout_error")
            log(f"超时错误: {exc}")
            return 4
        except Exception as exc:
            _screenshot(page, "unexpected_error")
            log(f"未预期错误: {exc}")
            return 5
        finally:
            try:
                ctx.close()
            except Exception:
                pass


def cmd_publish(args: argparse.Namespace) -> int:
    items = discover_queue_items()
    if not items:
        log("队列为空，本次跳过发布。")
        return 0

    item = items[0]
    meta = load_meta(item["meta_path"])
    retries = max(0, int(getattr(args, "retries", 2)))
    backoffs = (5, 15, 30)

    rc = 0
    for attempt in range(retries + 1):
        rc = _publish_once(item, meta, args)
        if rc != 4 or attempt >= retries:
            break
        wait_s = backoffs[min(attempt, len(backoffs) - 1)]
        log(f"发布遇到超时错误，将在 {wait_s}s 后进行第 {attempt + 1}/{retries} 次重试...")
        time.sleep(wait_s)

    if rc not in (0, 2):
        _send_alert(
            "咕咕嘎嘎抖音发布失败",
            f"条目 {item['name']} 发布失败（退出码={rc}），已保留在 queue/ 等待排查。",
        )
    return rc


def cmd_install_launchd(_args: argparse.Namespace) -> int:
    ensure_dirs()
    venv_python = PROJECT_ROOT / ".venv" / "bin" / "python"
    # Keep symlink path (.venv/bin/python) instead of .resolve() so venv site-packages stay active!
    python_bin = venv_python if venv_python.exists() else Path(sys.executable).absolute()
    plist_path = BASE_DIR / f"{LAUNCHD_LABEL}.plist"
    plist_data = {
        "Label": LAUNCHD_LABEL,
        "ProgramArguments": [
            str(python_bin),
            str(BASE_DIR / "publisher.py"),
            "publish",
            "--headed",
        ],
        "WorkingDirectory": str(BASE_DIR),
        "StartCalendarInterval": [
            {"Hour": 9, "Minute": 0},
            {"Hour": 17, "Minute": 30},
        ],
        "StandardOutPath": str(LOGS_DIR / "launchd_stdout.log"),
        "StandardErrorPath": str(LOGS_DIR / "launchd_stderr.log"),
        "EnvironmentVariables": {
            "PATH": os.environ.get("PATH", "/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin"),
            "LANG": "zh_CN.UTF-8",
        },
        "RunAtLoad": False,
    }
    with plist_path.open("wb") as f:
        plistlib.dump(plist_data, f)

    target = Path.home() / "Library" / "LaunchAgents" / f"{LAUNCHD_LABEL}.plist"
    print(f"已生成定时任务配置文件: {plist_path}")
    print("\n启用每天 09:00 与 17:30 自动执行，请在终端运行:")
    print(f"  cp '{plist_path}' '{target}'")
    print(f"  launchctl unload '{target}' 2>/dev/null || true")
    print(f"  launchctl load '{target}'")
    print("\n如需卸载定时任务:")
    print(f"  launchctl unload '{target}' && rm -f '{target}'")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="咕咕嘎嘎抖音图文每日自动发布工具")
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("status", help="查看待发队列与已发数量")

    login_p = sub.add_parser("login", help="打开本机 Chrome 扫码登录并自动保存登录态")
    login_p.add_argument("--reset", action="store_true", help="清空旧账号登录态后重新扫码")

    sub.add_parser("switch-account", help="清空旧登录态并切换新抖音账号")

    pub = sub.add_parser("publish", help="发布队列中下一条图文（默认本机 Chrome 有头模式）")
    pub.add_argument("--dry-run", action="store_true", help="只填表截图，不点击发布")
    pub.add_argument("--headed", action="store_true", default=True, help="显示浏览器窗口运行（默认开启）")
    pub.add_argument("--headless", action="store_true", help="强制使用无头模式运行（不推荐，易掉登录）")
    pub.add_argument("--retries", type=int, default=2, help="超时等瞬时故障重试次数（默认 2）")

    sub.add_parser("install-launchd", help="生成每天 09:00 与 17:30 的 macOS launchd plist 配置")
    return parser


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()
    handlers = {
        "status": cmd_status,
        "login": cmd_login,
        "switch-account": cmd_switch_account,
        "publish": cmd_publish,
        "install-launchd": cmd_install_launchd,
    }
    return handlers[args.command](args)


if __name__ == "__main__":
    raise SystemExit(main())
