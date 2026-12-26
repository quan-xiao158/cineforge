#!/usr/bin/env python3
"""Assemble the Home Alone 2 x Gugugaga 0-41s timeline directly inside Editroom via its local MCP server (127.0.0.1:47920/mcp)."""

from __future__ import annotations

import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

EDITROOM_MCP_URL = "http://127.0.0.1:47920/mcp"
ROOT = Path(__file__).resolve().parent.parent
SWAPS = ROOT / "swaps"
RAW = SWAPS / "raw"


def mcp_call(payload: dict, session_id: str | None = None) -> tuple[str | None, dict]:
    data = json.dumps(payload).encode("utf-8")
    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
    }
    if session_id:
        headers["Mcp-Session-Id"] = session_id
    req = urllib.request.Request(EDITROOM_MCP_URL, data=data, headers=headers, method="POST")
    with urllib.request.urlopen(req, timeout=15) as resp:
        sid = resp.headers.get("Mcp-Session-Id") or session_id
        raw = resp.read().decode("utf-8", errors="replace").strip()
    # Handle either plain JSON or SSE `data: {...}` lines
    for line in reversed(raw.splitlines()):
        s = line.strip()
        if s.startswith("data:"):
            s = s[5:].strip()
        if s.startswith("{"):
            return sid, json.loads(s)
    return sid, {"raw": raw}


def resolve_timeline_clips() -> list[dict]:
    shot1_final = SWAPS / "gugugaga_plaza_shot1_lobby" / "final" / "gugugaga_plaza_shot1_lobby.mp4"
    shot2_final = SWAPS / "gugugaga_plaza_shot2_corridor" / "final" / "gugugaga_plaza_shot2_corridor.mp4"
    return [
        {
            "label": "02 大堂入场 (18.2s-30.8s 圣诞咕咕嘎嘎替换)",
            "path": shot1_final if shot1_final.is_file() else (RAW / "02_plaza_lobby_kevin_src.mp4"),
            "swapped": shot1_final.is_file(),
        },
        {
            "label": "03 水晶吊灯空镜 (30.8s-33.3s 无人空镜保留)",
            "path": RAW / "03_plaza_chandelier_keep.mp4",
            "swapped": False,
        },
        {
            "label": "04 走廊问路特朗普 (33.4s-41.3s 圣诞咕咕嘎嘎换人+换声)",
            "path": shot2_final if shot2_final.is_file() else (RAW / "04_plaza_corridor_trump_src.mp4"),
            "swapped": shot2_final.is_file(),
        },
    ]


def main() -> int:
    try:
        sid, init_res = mcp_call(
            {
                "jsonrpc": "2.0",
                "id": 1,
                "method": "initialize",
                "params": {
                    "protocolVersion": "2025-03-26",
                    "capabilities": {},
                    "clientInfo": {"name": "cineforge-editroom-bridge", "version": "1.0"},
                },
            }
        )
    except urllib.error.URLError:
        print(
            "未连接到 Editroom MCP (127.0.0.1:47920)。\n"
            "请先打开 Editroom.app，并在菜单栏 Settings › Magic 中开启 'Let AI apps edit in Editroom' 开关后再试。",
            file=sys.stderr,
        )
        return 2

    try:
        mcp_call({"jsonrpc": "2.0", "method": "notifications/initialized"}, sid)
    except Exception:
        pass

    _, tools_res = mcp_call({"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}}, sid)
    tools = {
        t["name"]: t.get("inputSchema", {}).get("properties", {})
        for t in tools_res.get("result", {}).get("tools", [])
    }
    print(f"Connected to Editroom MCP ({len(tools)} tools available).")

    clips = resolve_timeline_clips()
    req_id = 10
    cursor_sec = 0.0

    for item in clips:
        p = item["path"]
        if not p.is_file():
            raise FileNotFoundError(f"Missing clip: {p}")
        status_tag = "已换人成片" if item["swapped"] else "原片素材"
        print(f"  -> Importing [{status_tag}] {item['label']}: {p.name}")

        # 1. Import media into Editroom project bin
        imp_props = tools.get("import_media", {})
        if "paths" in imp_props:
            imp_args = {"paths": [str(p)]}
        elif "files" in imp_props:
            imp_args = {"files": [str(p)]}
        else:
            imp_args = {"path": str(p)}

        req_id += 1
        _, imp_out = mcp_call(
            {"jsonrpc": "2.0", "id": req_id, "method": "tools/call", "params": {"name": "import_media", "arguments": imp_args}},
            sid,
        )

        # Extract media identifier if returned in tool result text
        media_ref = p.name
        content_items = imp_out.get("result", {}).get("content", [])
        if content_items and isinstance(content_items[0], dict):
            txt = content_items[0].get("text", "")
            try:
                parsed = json.loads(txt)
                if isinstance(parsed, dict) and parsed.get("id"):
                    media_ref = parsed["id"]
                elif isinstance(parsed, list) and parsed and isinstance(parsed[0], dict) and parsed[0].get("id"):
                    media_ref = parsed[0]["id"]
            except Exception:
                pass

        # 2. Append clip onto Track V1
        add_props = tools.get("add_clip", {})
        add_args: dict = {}
        for key in ("media", "media_id", "clip", "name", "path", "file"):
            if key in add_props:
                add_args[key] = str(p) if key in ("path", "file") else media_ref
                break
        if "track" in add_props:
            add_args["track"] = "V1"
        if "at" in add_props:
            add_args["at"] = round(cursor_sec, 3)
        elif "start" in add_props and "at" not in add_props and "in" in add_props:
            add_args["start"] = round(cursor_sec, 3)

        req_id += 1
        _, add_out = mcp_call(
            {"jsonrpc": "2.0", "id": req_id, "method": "tools/call", "params": {"name": "add_clip", "arguments": add_args}},
            sid,
        )
        print(f"     Added to timeline: {json.dumps(add_out.get('result', add_out), ensure_ascii=False)[:180]}")

    print("\nEditroom 时间线装配完成！可在 Editroom 中实时预览、统一调色或按 -14 LUFS 导出。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
