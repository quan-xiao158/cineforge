"""Pure-Python HTML/CSS/JS renderer for the minimal 3-tab CineForge dashboard."""

from __future__ import annotations

_DASHBOARD_HTML = r"""<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<title>CineForge Review Studio</title>
<style>
  :root {
    color-scheme: dark;
    --bg: #0c0f14;
    --surface: #131822;
    --surface-2: #18202c;
    --border: #253042;
    --border-strong: #33435c;
    --text: #e6ecf5;
    --muted: #8f9eb5;
    --accent: #529dff;
    --accent-soft: rgba(82, 157, 255, 0.14);
    --ok: #3fb950;
    --ok-soft: rgba(63, 185, 80, 0.14);
    --warn: #d29922;
    --warn-soft: rgba(210, 153, 34, 0.16);
    --err: #f85149;
    --err-soft: rgba(248, 81, 73, 0.15);
    --radius: 10px;
    --scrollbar-track: #11161f;
    --scrollbar-thumb: #394860;
    scrollbar-color: var(--scrollbar-thumb) var(--scrollbar-track);
    accent-color: var(--accent);
  }
  @supports not (scrollbar-color: auto) {
    ::-webkit-scrollbar { width: 10px; height: 10px; }
    ::-webkit-scrollbar-track { background: var(--scrollbar-track); }
    ::-webkit-scrollbar-thumb { background: var(--scrollbar-thumb); border-radius: 6px; }
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: var(--bg); color: var(--text); }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
    font-size: 14px;
    line-height: 1.5;
    min-height: 100vh;
  }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
  .tnum { font-variant-numeric: tabular-nums; }
  .muted { color: var(--muted); }
  .small { font-size: 12px; }
  .hidden { display: none !important; }

  /* Top bar */
  .topbar {
    position: sticky;
    top: 0;
    z-index: 20;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 20px;
    background: rgba(12, 15, 20, 0.92);
    border-bottom: 1px solid var(--border);
    backdrop-filter: blur(10px);
  }
  .brand-row { display: flex; align-items: center; gap: 12px; min-width: 0; }
  .brand { font-weight: 700; font-size: 15px; letter-spacing: -0.01em; white-space: nowrap; }
  .brand-dot {
    display: inline-block; width: 9px; height: 9px; border-radius: 50%;
    background: var(--accent); margin-right: 6px; vertical-align: middle;
  }
  .topbar-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

  button, select, input {
    font: inherit;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 6px 11px;
  }
  button { cursor: pointer; display: inline-flex; align-items: center; gap: 6px; transition: border-color .15s, background .15s; }
  button:hover { border-color: var(--accent); background: var(--surface-2); }
  button:disabled { opacity: 0.55; cursor: not-allowed; }
  select { max-width: 260px; }
  input[type="search"] { min-width: 200px; flex: 1 1 200px; max-width: 340px; }

  /* Tabs */
  .tabs-wrap {
    border-bottom: 1px solid var(--border);
    background: var(--bg);
    padding: 0 20px;
  }
  .tabs {
    max-width: 1320px;
    margin: 0 auto;
    display: flex;
    gap: 4px;
    overflow-x: auto;
  }
  .tab-btn {
    border: none;
    border-bottom: 2px solid transparent;
    border-radius: 0;
    background: transparent;
    color: var(--muted);
    padding: 11px 16px;
    font-weight: 500;
    white-space: nowrap;
  }
  .tab-btn:hover { background: transparent; color: var(--text); border-color: var(--border-strong); }
  .tab-btn.active { color: var(--accent); border-bottom-color: var(--accent); }

  /* Layout */
  .container { max-width: 1320px; margin: 0 auto; padding: 20px; display: grid; gap: 18px; }
  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 16px 18px;
    display: grid;
    gap: 12px;
  }
  .card-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .card-title { margin: 0; font-size: 15px; font-weight: 600; }

  /* Badges & status pills */
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 9px;
    border-radius: 999px;
    font-size: 12px;
    border: 1px solid var(--border);
    background: var(--surface-2);
    color: var(--text);
    white-space: nowrap;
  }
  .badge.ok { border-color: rgba(63,185,80,.45); background: var(--ok-soft); color: #7ee787; }
  .badge.warn { border-color: rgba(210,153,34,.55); background: var(--warn-soft); color: #f2cc60; }
  .badge.err { border-color: rgba(248,81,73,.5); background: var(--err-soft); color: #ffa198; }
  .badge.accent { border-color: rgba(82,157,255,.5); background: var(--accent-soft); color: #9ecbff; }
  .badge-btn { cursor: pointer; }
  .badge-btn:hover { filter: brightness(1.12); }

  .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--muted); flex-shrink: 0; }
  .dot.ok { background: var(--ok); }
  .dot.warn { background: var(--warn); }
  .dot.err { background: var(--err); }
  .dot.accent { background: var(--accent); }

  /* Runtime grid */
  .runtime-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 12px;
  }
  .stat-box {
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 12px 14px;
    display: grid;
    gap: 4px;
  }
  .stat-label { font-size: 12px; color: var(--muted); }
  .stat-value { font-size: 15px; font-weight: 600; }
  .session-list { display: grid; gap: 6px; margin-top: 4px; }
  .session-item {
    font-size: 12px;
    padding: 6px 10px;
    border-radius: 6px;
    background: var(--warn-soft);
    border: 1px solid rgba(210, 153, 34, 0.45);
    color: #f8e3a1;
    word-break: break-all;
  }

  /* Progress */
  .progress-track {
    width: 100%;
    height: 10px;
    border-radius: 999px;
    background: #090c10;
    border: 1px solid var(--border);
    overflow: hidden;
  }
  .progress-fill {
    height: 100%;
    background: linear-gradient(90deg, #3b82f6, #58a6ff);
    transition: width .25s ease;
  }
  .progress-fill.done { background: linear-gradient(90deg, #2ea043, #3fb950); }
  .progress-fill.err { background: linear-gradient(90deg, #da3633, #f85149); }
  .meta-row { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; }

  .shot-pills { display: flex; flex-wrap: wrap; gap: 7px; }
  .shot-pill {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 4px 10px; border-radius: 7px; font-size: 12px;
    border: 1px solid var(--border); background: var(--surface-2);
  }
  .shot-pill.done { border-color: rgba(63,185,80,.4); background: var(--ok-soft); }
  .shot-pill.rendering, .shot-pill.running { border-color: rgba(82,157,255,.5); background: var(--accent-soft); }
  .shot-pill.failed, .shot-pill.error { border-color: rgba(248,81,73,.5); background: var(--err-soft); }

  /* Log details */
  details.log-box {
    border: 1px solid var(--border);
    border-radius: 8px;
    background: #0a0d12;
  }
  details.log-box summary {
    cursor: pointer;
    padding: 9px 12px;
    font-size: 13px;
    color: var(--muted);
    user-select: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  details.log-box[open] summary { border-bottom: 1px solid var(--border); color: var(--text); }
  .log-controls { display: flex; align-items: center; gap: 8px; padding: 8px 12px 0; }
  pre.log-pre {
    margin: 0;
    padding: 10px 12px 12px;
    max-height: 280px;
    overflow: auto;
    font-size: 12px;
    line-height: 1.45;
    color: #c9d5e8;
    white-space: pre-wrap;
    word-break: break-all;
  }

  /* Table */
  .table-wrap { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--border); white-space: nowrap; }
  th { color: var(--muted); font-weight: 500; font-size: 12px; }
  tr:last-child td { border-bottom: none; }

  /* Filters */
  .toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
  .seg-group { display: inline-flex; border: 1px solid var(--border); border-radius: 8px; overflow: hidden; }
  .seg-btn { border: none; border-radius: 0; background: var(--surface-2); color: var(--muted); padding: 6px 12px; font-size: 13px; }
  .seg-btn + .seg-btn { border-left: 1px solid var(--border); }
  .seg-btn.active { background: var(--accent-soft); color: #9ecbff; }
  .pill-row { display: flex; flex-wrap: wrap; gap: 6px; }
  .cat-pill {
    padding: 4px 11px; border-radius: 999px; font-size: 12px;
    background: var(--surface-2); color: var(--muted); border: 1px solid var(--border);
  }
  .cat-pill.active { background: var(--accent-soft); color: #9ecbff; border-color: rgba(82,157,255,.5); }

  /* Asset grid */
  .asset-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
    gap: 14px;
  }
  .asset-card {
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 9px;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }
  .asset-preview {
    height: 156px;
    background: #090c10;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    border-bottom: 1px solid var(--border);
  }
  .asset-preview img { width: 100%; height: 100%; object-fit: cover; cursor: zoom-in; }
  .asset-preview video { width: 100%; height: 100%; object-fit: contain; background: #000; }
  .asset-preview audio { width: 92%; }
  .asset-body { padding: 10px 11px; display: grid; gap: 7px; flex: 1; align-content: space-between; }
  .asset-name {
    font-weight: 600; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .asset-tags { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
  .asset-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .copy-btn { padding: 3px 9px; font-size: 12px; border-radius: 6px; }

  /* Review / Screening */
  .finals-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(360px, 1fr));
    gap: 16px;
  }
  .shots-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
    gap: 14px;
  }
  .shot-card {
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 9px;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }
  .shot-card video, .final-card video {
    width: 100%;
    max-height: 340px;
    background: #000;
    display: block;
  }
  .final-card {
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 9px;
    overflow: hidden;
  }
  .shot-card-body, .final-card-body { padding: 10px 12px; display: grid; gap: 6px; }
  .video-empty {
    height: 180px; display: flex; align-items: center; justify-content: center;
    background: #090c10; color: var(--muted); font-size: 13px; border-bottom: 1px solid var(--border);
  }

  .empty {
    padding: 28px 16px;
    text-align: center;
    color: var(--muted);
    background: var(--surface-2);
    border: 1px dashed var(--border);
    border-radius: 8px;
  }

  /* Native modal dialog */
  dialog#lightbox {
    max-width: min(92vw, 1180px);
    max-height: 92vh;
    padding: 0;
    border: 1px solid var(--border-strong);
    border-radius: 12px;
    background: var(--surface);
    color: var(--text);
    box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
  }
  dialog#lightbox::backdrop {
    background: rgba(0, 0, 0, 0.72);
    backdrop-filter: blur(3px);
  }
  .dialog-head {
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    padding: 12px 16px; border-bottom: 1px solid var(--border);
  }
  .dialog-title { margin: 0; font-size: 14px; font-weight: 600; word-break: break-all; }
  .dialog-body { padding: 14px; display: flex; justify-content: center; align-items: center; background: #07090d; }
  .dialog-body img, .dialog-body video { max-width: 86vw; max-height: 76vh; border-radius: 6px; }

  /* Toast */
  .toast {
    position: fixed;
    right: 20px;
    bottom: 20px;
    z-index: 50;
    padding: 9px 14px;
    border-radius: 8px;
    background: var(--surface-2);
    border: 1px solid var(--border-strong);
    color: var(--text);
    font-size: 13px;
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.45);
  }
  .toast.err { border-color: rgba(248, 81, 73, 0.65); color: #ffb4ae; }
</style>
</head>
<body>
  <header class="topbar">
    <div class="brand-row">
      <span class="brand"><span class="brand-dot" aria-hidden="true"></span>CineForge Studio</span>
      <select id="storySelect" aria-label="切换项目"></select>
    </div>
    <div class="topbar-right">
      <button id="colabStatusBadge" type="button" class="badge badge-btn" title="点击查看 Colab GPU 实时状态">
        <span class="dot"></span><span>Colab 检测中…</span>
      </button>
      <span id="assetCountBadge" class="badge tnum hidden" title="本地 SQLite 资产总数">
        <span class="dot"></span><span>资产 0</span>
      </span>
      <span id="vaultStatusBadge" class="badge hidden" title="Google Drive Vault 挂载状态">
        <span class="dot"></span><span>Vault 未配置</span>
      </span>
      <span id="sseBadge" class="badge" title="实时进度推送状态">
        <span class="dot"></span><span>SSE</span>
      </span>
      <button id="refreshAllBtn" type="button">刷新</button>
    </div>
  </header>

  <nav class="tabs-wrap" aria-label="主视图切换">
    <div class="tabs" role="tablist">
      <button type="button" role="tab" class="tab-btn active" data-tab="monitor" aria-selected="true">运行监控</button>
      <button type="button" role="tab" class="tab-btn" data-tab="assets" aria-selected="false">项目资产</button>
      <button type="button" role="tab" class="tab-btn" data-tab="review" aria-selected="false">项目看片</button>
    </div>
  </nav>

  <main class="container">
    <!-- Tab 1: Monitor -->
    <section id="tab-monitor" role="tabpanel">
      <div class="card">
        <div class="card-head">
          <h2 class="card-title">运行环境与 Colab GPU</h2>
          <button id="refreshRuntimeBtn" type="button">刷新实时状态</button>
        </div>
        <div id="runtimeGrid" class="runtime-grid">
          <div class="empty">正在检查本地环境与 Colab 会话…</div>
        </div>
        <div id="colabSessionsWrap" class="hidden"></div>
      </div>

      <div class="card">
        <div class="card-head">
          <h2 class="card-title">当前项目渲染进度</h2>
          <span id="progressMeta" class="muted small tnum"></span>
        </div>
        <div id="progressBody">
          <div class="empty">选择项目后自动订阅实时进度。</div>
        </div>
        <details id="logDetails" class="log-box">
          <summary>
            <span>实时日志（最近 50 行）</span>
            <span id="logSummaryMeta" class="small mono muted">默认折叠</span>
          </summary>
          <div class="log-controls hidden" id="logControls">
            <label for="logSelect" class="small muted">日志文件：</label>
            <select id="logSelect"></select>
          </div>
          <pre id="logPre" class="log-pre mono">暂无日志。</pre>
        </details>
      </div>

      <div class="card hidden" id="recentRunsCard">
        <div class="card-head">
          <h2 class="card-title">最近运行记录</h2>
        </div>
        <div id="recentRunsWrap" class="table-wrap"></div>
      </div>
    </section>

    <!-- Tab 2: Assets -->
    <section id="tab-assets" role="tabpanel" class="hidden">
      <div class="card">
        <div class="card-head">
          <h2 class="card-title">资产浏览器</h2>
          <span id="assetCountLabel" class="muted small tnum"></span>
        </div>
        <div class="toolbar">
          <div class="seg-group" role="group" aria-label="资产范围">
            <button type="button" class="seg-btn active" data-scope="workspace">全部工作区资产</button>
            <button type="button" class="seg-btn" data-scope="story">当前项目资产</button>
          </div>
          <input id="assetSearch" type="search" placeholder="搜索文件名、项目名或路径…" aria-label="搜索资产">
        </div>
        <div id="categoryPills" class="pill-row"></div>
        <div id="assetGrid" class="asset-grid">
          <div class="empty">正在加载资产…</div>
        </div>
      </div>
    </section>

    <!-- Tab 3: Review -->
    <section id="tab-review" role="tabpanel" class="hidden">
      <div class="card">
        <div class="card-head">
          <h2 class="card-title">成片交付</h2>
          <span id="finalsCount" class="muted small tnum"></span>
        </div>
        <div id="finalsGrid" class="finals-grid">
          <div class="empty">当前项目暂无成片。</div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h2 class="card-title">分镜看片与 Take 切换</h2>
          <span id="shotsCount" class="muted small tnum"></span>
        </div>
        <div id="shotsGrid" class="shots-grid">
          <div class="empty">当前项目暂无分镜。</div>
        </div>
      </div>
    </section>
  </main>

  <dialog id="lightbox" closedby="any" aria-labelledby="lightboxTitle">
    <div class="dialog-head">
      <h3 id="lightboxTitle" class="dialog-title mono">预览</h3>
      <form method="dialog" style="margin:0;">
        <button type="submit" aria-label="关闭预览">关闭</button>
      </form>
    </div>
    <div id="lightboxBody" class="dialog-body"></div>
  </dialog>

  <div id="toast" class="toast hidden" role="status" aria-live="polite"></div>

<script>
(() => {
  "use strict";

  const CATEGORIES = [
    ["all", "全部"],
    ["characters", "角色"],
    ["scenes", "场景"],
    ["props", "道具"],
    ["keyframes", "关键帧"],
    ["audio", "音频"],
    ["loras", "LoRA"],
    ["previs", "3D预演"],
    ["videos", "视频与成片"],
  ];

  const CAT_LABELS = {
    characters: "角色",
    scenes: "场景",
    props: "道具",
    keyframes: "关键帧",
    audio: "音频",
    loras: "LoRA",
    previs: "3D预演",
    finals: "成片",
    renders: "分镜",
    models3d: "3D模型",
    other: "其他",
  };

  const state = {
    tab: "monitor",
    stories: [],
    activeKey: null,
    storyState: null,
    runtime: null,
    progress: null,
    selectedLog: "",
    assetScope: "workspace",
    assetCategory: "all",
    assetQuery: "",
    workspaceAssets: null,
    sse: null,
    lastProgressSig: "",
    toastTimer: null,
  };

  const $ = (id) => document.getElementById(id);

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === "class") node.className = String(v);
        else if (k === "text") node.textContent = String(v);
        else if (k.startsWith("on") && typeof v === "function") {
          node.addEventListener(k.slice(2).toLowerCase(), v);
        } else if (v === true) {
          node.setAttribute(k, "");
        } else {
          node.setAttribute(k, String(v));
        }
      }
    }
    if (children) {
      for (const ch of Array.isArray(children) ? children : [children]) {
        if (ch === null || ch === undefined || ch === false) continue;
        node.appendChild(typeof ch === "string" ? document.createTextNode(ch) : ch);
      }
    }
    return node;
  }

  function clearAndAppend(container, node) {
    container.replaceChildren();
    if (Array.isArray(node)) node.forEach((n) => n && container.appendChild(n));
    else if (node) container.appendChild(node);
  }

  function showToast(msg, isErr) {
    const t = $("toast");
    t.textContent = msg;
    t.className = "toast" + (isErr ? " err" : "");
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => t.classList.add("hidden"), 2600);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      showToast("已复制：" + text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
        showToast("已复制：" + text);
      } catch {
        showToast("复制失败，请手动复制", true);
      } finally {
        ta.remove();
      }
    }
  }

  function fmtBytes(bytes) {
    if (!bytes || bytes <= 0) return "0 B";
    const units = ["B", "KB", "MB", "GB"];
    let i = 0;
    let v = bytes;
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
    return (v >= 100 || i === 0 ? v.toFixed(0) : v.toFixed(1)) + " " + units[i];
  }

  function fmtSec(sec) {
    if (sec === null || sec === undefined || Number.isNaN(Number(sec))) return "";
    const s = Number(sec);
    if (s < 60) return s.toFixed(1) + "s";
    const m = Math.floor(s / 60);
    return m + "m " + Math.round(s % 60) + "s";
  }

  function storyMediaUrl(storyKey, relPath) {
    const encRel = String(relPath || "").split("/").map(encodeURIComponent).join("/");
    return "/api/stories/" + encodeURIComponent(storyKey) + "/media/" + encRel;
  }

  // Lightbox native <dialog> + fallback for browsers without closedby (Safari)
  const lightbox = $("lightbox");
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    lightbox.addEventListener("click", (event) => {
      if (event.target !== lightbox) return;
      const rect = lightbox.getBoundingClientRect();
      const inside = (
        rect.top <= event.clientY && event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX && event.clientX <= rect.left + rect.width
      );
      if (!inside) lightbox.close();
    });
  }
  lightbox.addEventListener("close", () => {
    const v = lightbox.querySelector("video");
    if (v) v.pause();
    $("lightboxBody").replaceChildren();
  });

  function openLightbox(title, url, kind) {
    $("lightboxTitle").textContent = title;
    const body = $("lightboxBody");
    if (kind === "video") {
      clearAndAppend(body, el("video", { src: url, controls: true, autoplay: true, preload: "metadata" }));
    } else {
      clearAndAppend(body, el("img", { src: url, alt: title }));
    }
    lightbox.showModal();
  }

  function setTab(tab) {
    state.tab = tab;
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      const active = btn.dataset.tab === tab;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    ["monitor", "assets", "review"].forEach((id) => {
      $("tab-" + id).classList.toggle("hidden", id !== tab);
    });
    if (tab === "assets" && state.assetScope === "workspace" && !state.workspaceAssets) {
      void loadWorkspaceAssets();
    }
  }

  function updateColabHeaderBadge() {
    const btn = $("colabStatusBadge");
    if (!state.runtime || !state.runtime.colab) {
      clearAndAppend(btn, [el("span", { class: "dot" }), el("span", { text: "Colab 检测中…" })]);
      btn.className = "badge badge-btn";
      return;
    }
    const c = state.runtime.colab;
    const count = (c.active_sessions || []).length;
    if (!c.authenticated) {
      btn.className = "badge badge-btn err";
      clearAndAppend(btn, [el("span", { class: "dot err" }), el("span", { text: "Colab 未登录" })]);
    } else if (count > 0) {
      btn.className = "badge badge-btn warn";
      clearAndAppend(btn, [el("span", { class: "dot warn" }), el("span", { text: "Colab 运行中: " + count + " 台" })]);
    } else {
      btn.className = "badge badge-btn ok";
      clearAndAppend(btn, [el("span", { class: "dot ok" }), el("span", { text: "Colab 0 台运行" })]);
    }
  }

  function renderRuntime() {
    updateColabHeaderBadge();
    const grid = $("runtimeGrid");
    const sessWrap = $("colabSessionsWrap");
    if (!state.runtime) {
      clearAndAppend(grid, el("div", { class: "empty", text: "暂未获取到运行环境信息。" }));
      sessWrap.classList.add("hidden");
      return;
    }
    const c = state.runtime.colab || {};
    const v = state.runtime.volcengine || {};
    const b = state.runtime.blender || {};
    const active = c.active_sessions || [];

    const colabLabel = !c.authenticated
      ? "未登录"
      : (active.length > 0 ? active.length + " 台活跃 GPU（计费中）" : "无活跃 GPU · 未计费");
    const colabTone = !c.authenticated ? "err" : (active.length > 0 ? "warn" : "ok");

    const cards = [
      el("div", { class: "stat-box" }, [
        el("div", { class: "stat-label", text: "Colab GPU 实例" }),
        el("div", { class: "stat-value" }, [
          el("span", { class: "badge " + colabTone }, [
            el("span", { class: "dot " + colabTone }),
            colabLabel,
          ]),
        ]),
        el("div", { class: "muted small", text: c.authenticated ? "账号授权有效" : (c.reason || "请运行 cineforge login") }),
      ]),
      el("div", { class: "stat-box" }, [
        el("div", { class: "stat-label", text: "火山方舟 Volcengine" }),
        el("div", { class: "stat-value" }, [
          el("span", { class: "badge " + (v.configured ? "ok" : "") }, [
            el("span", { class: "dot " + (v.configured ? "ok" : "") }),
            v.configured ? "ARK_API_KEY 已配置" : "未配置",
          ]),
        ]),
        el("div", { class: "muted small mono", text: v.endpoint_hint || "-" }),
      ]),
      el("div", { class: "stat-box" }, [
        el("div", { class: "stat-label", text: "本地 Blender" }),
        el("div", { class: "stat-value" }, [
          el("span", { class: "badge " + (b.installed ? "ok" : "") }, [
            el("span", { class: "dot " + (b.installed ? "ok" : "") }),
            b.installed ? "已就绪" : "未检测到",
          ]),
        ]),
        el("div", { class: "muted small mono", text: b.version || "可选依赖（3D 预演用）" }),
      ]),
    ];
    clearAndAppend(grid, cards);

    if (active.length > 0) {
      sessWrap.classList.remove("hidden");
      clearAndAppend(sessWrap, el("div", { class: "session-list" }, [
        el("div", { class: "small muted", text: "检测到以下活跃 Colab 会话（用完记得 cineforge stop --all 停机）：" }),
        ...active.map((line) => el("div", { class: "session-item mono", text: line })),
      ]));
    } else {
      sessWrap.classList.add("hidden");
    }
  }

  function renderProgress() {
    const body = $("progressBody");
    const meta = $("progressMeta");
    const snap = state.progress;
    const rp = (snap && snap.render_progress) || (state.storyState && state.storyState.render_progress) || null;
    const localJob = snap && snap.active_local_job;

    if (!rp && !localJob) {
      meta.textContent = "";
      clearAndAppend(body, el("div", { class: "empty", text: "当前项目暂无运行中或历史渲染进度。" }));
    } else {
      const nodes = [];
      if (localJob && localJob.status === "running") {
        nodes.push(el("div", { class: "badge accent", text: "本地任务进行中：" + localJob.action + " · " + (localJob.message || "") }));
      }
      if (rp) {
        const status = String(rp.status || "idle").toLowerCase();
        const pct = Math.max(0, Math.min(100, Number(rp.percent || 0)));
        const done = Number(rp.completed_shots || 0);
        const total = Number(rp.total_shots || 0);
        const tone = status === "completed" ? "ok" : (status === "failed" || status === "error" ? "err" : "accent");
        meta.textContent = done + "/" + total + " 镜 · " + pct.toFixed(0) + "%";

        const fillCls = "progress-fill" + (status === "completed" ? " done" : (tone === "err" ? " err" : ""));
        nodes.push(el("div", { class: "progress-track" }, el("div", { class: fillCls, style: "width:" + pct + "%" })));

        const infoChips = [
          el("span", { class: "badge " + tone, text: rp.status || "unknown" }),
        ];
        if (rp.gpu_name) infoChips.push(el("span", { class: "badge mono", text: rp.gpu_name + (rp.vram_gb ? " (" + Math.round(rp.vram_gb) + "GB)" : "") }));
        else if (rp.gpu_requested) infoChips.push(el("span", { class: "badge mono", text: "GPU: " + rp.gpu_requested }));
        if (rp.effective_quant) infoChips.push(el("span", { class: "badge mono", text: "量化: " + rp.effective_quant }));
        if (rp.phase) infoChips.push(el("span", { class: "muted small", text: "阶段：" + rp.phase }));
        if (rp.message) infoChips.push(el("span", { class: "small", text: rp.message }));
        nodes.push(el("div", { class: "meta-row" }, infoChips));

        if (rp.error) {
          nodes.push(el("div", { class: "badge err mono", text: "错误：" + rp.error }));
        }

        const shotsMap = rp.shots || {};
        const shotIds = Object.keys(shotsMap);
        if (shotIds.length > 0) {
          nodes.push(el("div", { class: "shot-pills" }, shotIds.map((sid) => {
            const s = shotsMap[sid] || {};
            const st = String(s.status || "pending").toLowerCase();
            const dotCls = st === "done" || st === "completed" ? "ok" : (st === "failed" || st === "error" ? "err" : (st === "rendering" || st === "running" ? "accent" : ""));
            return el("span", { class: "shot-pill " + st }, [
              el("span", { class: "dot " + dotCls }),
              el("span", { class: "mono", text: sid }),
              el("span", { class: "muted tnum", text: s.elapsed_sec ? fmtSec(s.elapsed_sec) : st }),
            ]);
          })));
        }
      }
      clearAndAppend(body, nodes);
    }

    // Logs (last 50 lines, collapsed by default)
    const logFiles = (snap && snap.log_files) || (state.storyState && state.storyState.logs) || [];
    const selLog = snap && snap.selected_log;
    const logControls = $("logControls");
    const logSelect = $("logSelect");
    const logPre = $("logPre");
    const logMeta = $("logSummaryMeta");

    if (logFiles.length > 0) {
      logControls.classList.toggle("hidden", logFiles.length <= 1);
      clearAndAppend(logSelect, logFiles.map((lf) =>
        el("option", { value: lf.name, text: lf.name, selected: (selLog && selLog.name === lf.name) || state.selectedLog === lf.name })
      ));
      if (selLog && Array.isArray(selLog.lines)) {
        const last50 = selLog.lines.slice(-50);
        logPre.textContent = last50.length ? last50.join("\n") : "日志文件为空。";
        logMeta.textContent = selLog.name + " · 显示最后 " + last50.length + " 行";
      } else {
        logPre.textContent = "暂无可读日志内容。";
        logMeta.textContent = logFiles.length + " 个日志文件";
      }
    } else {
      logControls.classList.add("hidden");
      logPre.textContent = "当前项目暂无日志文件。";
      logMeta.textContent = "无日志";
    }

    // Recent runs
    const runs = (snap && snap.recent_runs) || [];
    const card = $("recentRunsCard");
    if (runs.length > 0) {
      card.classList.remove("hidden");
      clearAndAppend($("recentRunsWrap"), el("table", null, [
        el("thead", null, el("tr", null, [
          el("th", { text: "Run ID" }),
          el("th", { text: "状态" }),
          el("th", { text: "引擎 / GPU" }),
          el("th", { text: "进度" }),
          el("th", { text: "开始时间" }),
        ])),
        el("tbody", null, runs.map((r) => {
          const st = String(r.status || "").toLowerCase();
          const tone = st === "completed" ? "ok" : (st === "failed" ? "err" : "accent");
          return el("tr", null, [
            el("td", { class: "mono small", text: r.run_id || "-" }),
            el("td", null, el("span", { class: "badge " + tone, text: r.status || "-" })),
            el("td", { class: "small mono", text: [r.backend, r.gpu_name || r.gpu_requested].filter(Boolean).join(" / ") || "-" }),
            el("td", { class: "tnum small", text: (r.completed_shots || 0) + "/" + (r.total_shots || 0) }),
            el("td", { class: "small muted mono", text: r.started_at ? String(r.started_at).slice(0, 19).replace("T", " ") : "-" }),
          ]);
        })),
      ]));
    } else {
      card.classList.add("hidden");
    }
  }

  function renderCategoryPills() {
    clearAndAppend($("categoryPills"), CATEGORIES.map(([id, label]) =>
      el("button", {
        type: "button",
        class: "cat-pill" + (state.assetCategory === id ? " active" : ""),
        text: label,
        onClick: () => {
          state.assetCategory = id;
          renderCategoryPills();
          renderAssets();
        },
      })
    ));
  }

  function collectStoryAssetsFlat() {
    const st = state.storyState;
    if (!st || !state.activeKey) return [];
    const out = [];
    const pushItem = (f, cat) => {
      if (!f || !f.rel_path) return;
      const k = f.kind || "other";
      if (!["image", "video", "audio", "model3d", "lora"].includes(k)) return;
      out.push({
        name: f.name || f.rel_path.split("/").pop(),
        rel_path: "stories/" + st.dir_name + "/" + f.rel_path,
        project: st.dir_name || st.story_id,
        category: cat,
        kind: k,
        size_bytes: f.size_bytes || 0,
        probe: f.probe || null,
        media_url: storyMediaUrl(state.activeKey, f.rel_path),
      });
    };
    Object.entries(st.assets || {}).forEach(([cat, list]) => {
      (Array.isArray(list) ? list : []).forEach((f) => pushItem(f, cat));
    });
    (st.keyframes || []).forEach((f) => pushItem(f, "keyframes"));
    (st.previs || []).forEach((f) => pushItem(f, "previs"));
    (st.finals || []).forEach((f) => pushItem(f, "finals"));
    return out;
  }

  function renderAssets() {
    const grid = $("assetGrid");
    const countLabel = $("assetCountLabel");
    let sourceItems = [];
    if (state.assetScope === "workspace") {
      if (!state.workspaceAssets) {
        countLabel.textContent = "";
        clearAndAppend(grid, el("div", { class: "empty", text: "正在扫描工作区资产…" }));
        return;
      }
      sourceItems = state.workspaceAssets.items || [];
    } else {
      sourceItems = collectStoryAssetsFlat();
    }

    const q = state.assetQuery.trim().toLowerCase();
    const cat = state.assetCategory;
    const filtered = sourceItems.filter((item) => {
      if (cat === "videos") {
        if (item.category !== "finals" && item.category !== "renders" && item.kind !== "video") return false;
      } else if (cat !== "all" && item.category !== cat) {
        return false;
      }
      if (q) {
        const hay = (item.name + " " + item.project + " " + item.rel_path + " " + (item.category || "")).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    countLabel.textContent = "共 " + filtered.length + " 项（总计 " + sourceItems.length + " 项）";
    if (filtered.length === 0) {
      clearAndAppend(grid, el("div", { class: "empty", text: "没有符合筛选条件的资产。" }));
      return;
    }

    clearAndAppend(grid, filtered.slice(0, 300).map((item) => {
      let preview;
      if (item.kind === "image") {
        preview = el("img", {
          src: item.media_url,
          alt: item.name,
          loading: "lazy",
          onClick: () => openLightbox(item.rel_path, item.media_url, "image"),
        });
      } else if (item.kind === "video") {
        preview = el("video", { src: item.media_url, controls: true, preload: "metadata" });
      } else if (item.kind === "audio") {
        preview = el("audio", { src: item.media_url, controls: true, preload: "metadata" });
      } else {
        preview = el("div", { class: "muted mono small", text: item.kind === "lora" ? "LoRA 权重" : "3D 模型" });
      }

      const probe = item.probe || {};
      const dims = probe.width && probe.height ? (probe.width + "×" + probe.height) : "";
      const metaParts = [fmtBytes(item.size_bytes)];
      if (dims) metaParts.push(dims);
      if (probe.duration) metaParts.push(fmtSec(probe.duration));

      return el("article", { class: "asset-card" }, [
        el("div", { class: "asset-preview" }, preview),
        el("div", { class: "asset-body" }, [
          el("div", null, [
            el("div", { class: "asset-name", title: item.rel_path, text: item.name }),
            el("div", { class: "asset-tags", style: "margin-top:5px;" }, [
              el("span", { class: "badge", text: CAT_LABELS[item.category] || item.category }),
              item.project ? el("span", { class: "badge mono", text: item.project }) : null,
            ]),
          ]),
          el("div", { class: "asset-foot" }, [
            el("span", { class: "muted small tnum", text: metaParts.join(" · ") }),
            el("button", {
              type: "button",
              class: "copy-btn",
              text: "复制路径",
              onClick: () => void copyText(item.rel_path),
            }),
          ]),
        ]),
      ]);
    }));
  }

  function renderReview() {
    const finalsGrid = $("finalsGrid");
    const shotsGrid = $("shotsGrid");
    const finalsCount = $("finalsCount");
    const shotsCount = $("shotsCount");
    const st = state.storyState;
    if (!st || !state.activeKey) {
      finalsCount.textContent = "";
      shotsCount.textContent = "";
      clearAndAppend(finalsGrid, el("div", { class: "empty", text: "请选择一个项目。" }));
      clearAndAppend(shotsGrid, el("div", { class: "empty", text: "请选择一个项目。" }));
      return;
    }

    const finals = (st.finals || []).filter((f) => f.kind === "video");
    finalsCount.textContent = finals.length + " 个成片";
    if (finals.length === 0) {
      clearAndAppend(finalsGrid, el("div", { class: "empty", text: "当前项目暂无成片 MP4。" }));
    } else {
      clearAndAppend(finalsGrid, finals.map((f) => {
        const url = storyMediaUrl(state.activeKey, f.rel_path);
        const probe = f.probe || {};
        const meta = [
          probe.duration ? fmtSec(probe.duration) : "",
          probe.width && probe.height ? (probe.width + "×" + probe.height) : "",
          fmtBytes(f.size_bytes),
        ].filter(Boolean).join(" · ");
        return el("article", { class: "final-card" }, [
          el("video", { src: url, controls: true, preload: "metadata" }),
          el("div", { class: "final-card-body" }, [
            el("div", { class: "card-head" }, [
              el("span", { class: "mono small", text: f.name }),
              el("button", { type: "button", class: "copy-btn", text: "复制路径", onClick: () => void copyText("stories/" + st.dir_name + "/" + f.rel_path) }),
            ]),
            el("div", { class: "muted small tnum", text: meta || f.rel_path }),
          ]),
        ]);
      }));
    }

    const shots = st.shots || [];
    shotsCount.textContent = shots.length + " 个镜头";
    if (shots.length === 0) {
      clearAndAppend(shotsGrid, el("div", { class: "empty", text: "当前项目暂无分镜。" }));
      return;
    }

    clearAndAppend(shotsGrid, shots.map((shot) => {
      const hasVideo = Boolean(shot.rendered && shot.render_rel);
      const vidUrl = hasVideo
        ? storyMediaUrl(state.activeKey, shot.render_rel) + (shot.active_take ? "?v=" + encodeURIComponent(shot.active_take) : "")
        : "";
      const media = hasVideo
        ? el("video", { src: vidUrl, controls: true, preload: "metadata" })
        : el("div", { class: "video-empty", text: "尚未渲染" });

      const takes = shot.takes || [];
      let takeControl = null;
      if (takes.length > 1) {
        const sel = el("select", {
          "aria-label": "切换 " + shot.id + " Take",
          onChange: async (ev) => {
            const takeId = ev.target.value;
            try {
              const res = await fetch("/api/pick", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ story: state.activeKey, shot_id: shot.id, take_id: takeId }),
              });
              if (!res.ok) throw new Error("切换失败");
              state.storyState = await res.json();
              renderReview();
              showToast(shot.id + " 已切换到 " + takeId);
            } catch (err) {
              showToast("切换 Take 失败：" + err.message, true);
            }
          },
        }, takes.map((t) => el("option", {
          value: t.take_id,
          text: t.take_id + (t.duration_sec ? " (" + fmtSec(t.duration_sec) + ")" : ""),
          selected: t.take_id === shot.active_take,
        })));
        takeControl = el("div", { class: "meta-row", style: "margin-top:4px;" }, [
          el("span", { class: "muted small", text: "Take：" }),
          sel,
        ]);
      }

      return el("article", { class: "shot-card" }, [
        media,
        el("div", { class: "shot-card-body" }, [
          el("div", { class: "card-head" }, [
            el("span", { class: "mono", style: "font-weight:600;", text: shot.id }),
            el("span", { class: "muted small tnum", text: fmtSec(shot.effective_duration_sec || shot.duration_sec) }),
          ]),
          el("div", { class: "asset-tags" }, [
            el("span", { class: "badge", text: shot.effective_backend || shot.backend || "-" }),
            el("span", { class: "badge mono", text: shot.mode || "-" }),
            shot.active_take ? el("span", { class: "badge ok mono", text: shot.active_take }) : null,
          ]),
          takeControl,
        ]),
      ]);
    }));
  }

  async function loadOverview() {
    try {
      const res = await fetch("/api/overview");
      if (!res.ok) return;
      const data = await res.json();
      const assetBadge = $("assetCountBadge");
      const count = Number(data.catalog_asset_count || 0);
      const assetTone = data.catalog_db_exists ? "accent" : "";
      assetBadge.className = "badge tnum" + (assetTone ? " " + assetTone : "");
      clearAndAppend(assetBadge, [
        el("span", { class: "dot" + (assetTone ? " " + assetTone : "") }),
        el("span", { text: "资产 " + count }),
      ]);

      const vaultBadge = $("vaultStatusBadge");
      let vaultLabel = "Vault 未配置";
      let vaultTone = "";
      if (data.vault_mounted) {
        vaultLabel = "Vault 已挂载";
        vaultTone = "ok";
      } else if (data.vault_configured) {
        vaultLabel = "Vault 离线";
        vaultTone = "warn";
      }
      vaultBadge.className = "badge" + (vaultTone ? " " + vaultTone : "");
      clearAndAppend(vaultBadge, [
        el("span", { class: "dot" + (vaultTone ? " " + vaultTone : "") }),
        el("span", { text: vaultLabel }),
      ]);
    } catch {
      // keep overview badges hidden when endpoint is unavailable
    }
  }

  async function loadRuntime(refresh) {
    try {
      const res = await fetch("/api/runtime/status" + (refresh ? "?refresh=1" : ""));
      if (!res.ok) throw new Error("HTTP " + res.status);
      state.runtime = await res.json();
      renderRuntime();
    } catch (err) {
      showToast("获取运行状态失败：" + err.message, true);
    }
  }

  async function loadWorkspaceAssets() {
    try {
      const res = await fetch("/api/workspace/assets");
      if (!res.ok) throw new Error("HTTP " + res.status);
      state.workspaceAssets = await res.json();
      renderAssets();
    } catch (err) {
      clearAndAppend($("assetGrid"), el("div", { class: "empty", text: "加载工作区资产失败：" + err.message }));
    }
  }

  async function loadStoryState(key) {
    const [stRes, progRes] = await Promise.all([
      fetch("/api/stories/" + encodeURIComponent(key) + "/state"),
      fetch("/api/stories/" + encodeURIComponent(key) + "/progress" + (state.selectedLog ? "?log=" + encodeURIComponent(state.selectedLog) : "")),
    ]);
    if (!stRes.ok) throw new Error("加载项目失败 (HTTP " + stRes.status + ")");
    state.storyState = await stRes.json();
    if (progRes.ok) state.progress = await progRes.json();
    renderProgress();
    if (state.assetScope === "story") renderAssets();
    renderReview();
  }

  function connectSSE(key) {
    if (state.sse) {
      state.sse.close();
      state.sse = null;
    }
    const badge = $("sseBadge");
    const setBadge = (tone, label) => {
      badge.className = "badge " + tone;
      clearAndAppend(badge, [el("span", { class: "dot " + tone }), el("span", { text: label })]);
    };
    if (!key) { setBadge("", "SSE 断开"); return; }

    setBadge("warn", "SSE 连接中");
    const url = "/api/stories/" + encodeURIComponent(key) + "/progress/stream" +
      (state.selectedLog ? "?log=" + encodeURIComponent(state.selectedLog) : "");
    const es = new EventSource(url);
    state.sse = es;
    state.lastProgressSig = "";

    es.onopen = () => setBadge("ok", "SSE 实时");
    es.addEventListener("progress", (ev) => {
      setBadge("ok", "SSE 实时");
      try {
        const snap = JSON.parse(ev.data);
        state.progress = snap;
        renderProgress();
        const rp = snap.render_progress || {};
        const sig = [rp.completed_shots, rp.status, snap.active_local_job && snap.active_local_job.status].join("|");
        if (state.lastProgressSig && sig !== state.lastProgressSig && (rp.status === "completed" || Number(rp.completed_shots || 0) > 0)) {
          void fetch("/api/stories/" + encodeURIComponent(key) + "/state")
            .then((r) => r.ok ? r.json() : null)
            .then((data) => { if (data) { state.storyState = data; renderReview(); } })
            .catch(() => {});
        }
        state.lastProgressSig = sig;
      } catch {
        // ignore malformed chunk
      }
    });
    es.onerror = () => setBadge(es.readyState === EventSource.CLOSED ? "err" : "warn", es.readyState === EventSource.CLOSED ? "SSE 断开" : "SSE 重连");
  }

  async function selectStory(key) {
    state.activeKey = key;
    state.selectedLog = "";
    const url = new URL(window.location.href);
    if (key) url.searchParams.set("story", key);
    else url.searchParams.delete("story");
    window.history.replaceState({}, "", url.toString());
    if (!key) return;
    try {
      await loadStoryState(key);
      connectSSE(key);
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function boot() {
    renderCategoryPills();

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => setTab(btn.dataset.tab));
    });
    $("colabStatusBadge").addEventListener("click", () => {
      setTab("monitor");
      void loadRuntime(true);
    });
    $("refreshRuntimeBtn").addEventListener("click", () => void loadRuntime(true));
    $("refreshAllBtn").addEventListener("click", async () => {
      await Promise.all([
        loadRuntime(true),
        loadOverview(),
        loadStories(),
        state.assetScope === "workspace" ? loadWorkspaceAssets() : Promise.resolve(),
      ]);
      if (state.activeKey) await loadStoryState(state.activeKey);
      showToast("已刷新");
    });
    $("storySelect").addEventListener("change", (ev) => void selectStory(ev.target.value));
    $("logSelect").addEventListener("change", (ev) => {
      state.selectedLog = ev.target.value;
      if (state.activeKey) {
        connectSSE(state.activeKey);
      }
    });
    document.querySelectorAll("[data-scope]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.assetScope = btn.dataset.scope;
        document.querySelectorAll("[data-scope]").forEach((b) => b.classList.toggle("active", b === btn));
        if (state.assetScope === "workspace" && !state.workspaceAssets) {
          void loadWorkspaceAssets();
        } else {
          renderAssets();
        }
      });
    });
    $("assetSearch").addEventListener("input", (ev) => {
      state.assetQuery = ev.target.value;
      renderAssets();
    });

    await Promise.all([loadRuntime(false), loadOverview(), loadStories(), loadWorkspaceAssets()]);
  }

  async function loadStories() {
    const res = await fetch("/api/stories");
    if (!res.ok) return;
    const data = await res.json();
    state.stories = data.stories || [];
    const sel = $("storySelect");
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get("story");
    const chosen = (state.activeKey && state.stories.some((s) => s.key === state.activeKey))
      ? state.activeKey
      : (fromUrl && state.stories.some((s) => s.key === fromUrl))
        ? fromUrl
        : (data.default_key || (state.stories[0] && state.stories[0].key) || null);

    clearAndAppend(sel, state.stories.length
      ? state.stories.map((s) => el("option", {
          value: s.key,
          text: (s.title || s.story_id) + " (" + s.rendered_count + "/" + s.shot_count + " 镜)",
          selected: s.key === chosen,
        }))
      : el("option", { value: "", text: "暂无项目" })
    );

    if (chosen && chosen !== state.activeKey) {
      await selectStory(chosen);
    } else if (chosen) {
      await loadStoryState(chosen);
    }
  }

  void boot();
})();
</script>
</body>
</html>
"""


def render_dashboard_html() -> str:
    """Return the self-contained pure-Python HTML document for the 3-tab dashboard."""
    return _DASHBOARD_HTML
