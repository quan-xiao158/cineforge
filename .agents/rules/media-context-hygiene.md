---
trigger: always_on
description: CineForge 视频/音频/图片媒体上下文瘦身与子代理隔离质检规范（防止大媒体常驻上下文拖慢会话）
---

# CineForge 媒体上下文卫生与子代理隔离质检规范

本规则仅对 CineForge 仓库生效。由于多轮对话每回合都会把历史上下文（含已读媒体 Base64）全量重传，主会话一旦 `read_file` 读入大视频或无损音频，后续每轮 TTFT 都会被拖慢至 2–5 分钟甚至超时。所有会话均须遵守以下规范。

---

## 1. 主会话零大媒体红线

- **严禁**在主会话中直接对任何视频文件（`.mp4` / `.mov` / `.webm` / `.mkv`）或无损音频（`.wav` / `.flac` / `.aiff`）调用 `read_file`。
- 主会话仅允许直接 `read_file` 轻量图片（单次任务累计不超过 4–6 张、单张 ≤ 500 KB 的关键帧或拼图）；需要逐张放大精查超过 4 张高清原图时，也应交由子代理隔离执行。

---

## 2. 标准隔离路径（`invoke_subagent`）

- 凡需要查看视频动态、亲耳试听音频（检查爆音、口型、底噪/鸟叫、响度），或批量逐张放大查图（检查手指、汉字、接缝、多版对比），统一调用 `invoke_subagent`（`TypeName="research"` 或 `self`，优先 `Model="flash"`）执行 `read_file`。
- 明确要求子代理仅返回**纯文本结构化质检报告**（时间轴、画面/音频异常点、结论与修改建议）。
- 大媒体只留在子代理的一次性上下文里，主会话始终保持零大媒体与 4–12 秒响应。

---

## 3. 媒体读取前强制瘦身门禁（子代理内同样遵守）

- **视频看画面**：优先 `ffprobe` + 关键帧拼图（contact sheet，JPEG，宽 ≤ 1600px，≤ 350 KB）；90% 的画面分析无需加载视频流。
- **视频看动态 / 音画同步**：必须先压缩为轻量 SDR 预览 MP4（`540p`、低码率 H.264、`64kbps` 单声道 AAC，**目标 ≤ 1.5 MB**）。
- **音频试听**：**绝对禁止直接 `read_file` 无损 `.wav`**；必须先转为单声道 `64kbps MP3`（通常 150–400 KB，比 WAV 小 15–25 倍）再交子代理试听。
- **多图对比**：同批次多张候选图先拼为一张对比网格图（JPEG q82，宽 ≤ 1600px，≤ 400 KB）看整体构图；确需核查局部细节时再由子代理单张精查。

---

## 4. 一键预处理工具命令

统一通过 `cineforge.workflows.media_proxy` 生成轻量审查副本（建议输出至临时或审查目录，如 `scratch/`、`.build/` 或 `review/`）：

```bash
# 1) 视频关键帧拼图（3×2，默认输出轻量 JPEG）
uv run --no-sync python -m cineforge.workflows.media_proxy sheet <input.mp4> -o <out/sheet.jpg>

# 2) 视频轻量动态预览（默认 540p / 目标 ≤ 1.5 MB / 64kbps 单声道 AAC）
uv run --no-sync python -m cineforge.workflows.media_proxy video <input.mp4> -o <out/proxy.mp4>

# 3) 音频或视频音轨试听代理（单声道 24kHz 64kbps MP3）
uv run --no-sync python -m cineforge.workflows.media_proxy audio <input.wav|mp4> -o <out/audio.mp3>

# 4) 多张候选图对比网格（默认 2 列 / 宽 ≤ 1600px JPEG）
uv run --no-sync python -m cineforge.workflows.media_proxy grid <img1> <img2> ... -o <out/grid.jpg>
```

视频与音频命令均支持 `--start SEC` 与 `--duration SEC` 只截取需要检查的片段。

---

## 5. 会话换轨与并发卫生

- 长片制作按阶段（① 拆片调研 → ② 资产/关键帧出图 → ③ 渲染与精修交付）分会话推进，直接引用已落盘的 `storyboard.json`、`plan_a_previews.md`、`review_report.json` 等文件无缝衔接。
- 同会话多轮后适时使用 `/compact`；避免多个带大媒体的会话同时并发传输，防止争抢上行带宽导致集体超时。
