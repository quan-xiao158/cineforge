# CineForge v2 可持续多平台视频生产平台架构设计文档

> **日期**：2026-12-26  
> **状态**：Approved Architecture Blueprint (v2)  
> **适用范围**：CineForge（影铸）整体平台演进（CLI / 多引擎后端 / 资产存储 / Google Drive 同步 / 极简 Web 看板 / Agent MCP 协同）

---

## 1. 背景与核心目标

CineForge 最初围绕 Google Colab GPU + MiniMax-H3 构建，随后快速扩展出火山方舟（即梦 Seedance / Seedream / Seed Audio）、Wan2.2-Animate / VACE / LoRA 训练、Google Flow MCP、可灵 Kling MCP、Nano Banana 3（`gemini-media` MCP）、本地音频工坊与抖音发布管线。随着接入平台和资产体量持续增长，原有骨架已难以承载长期演进。

本架构设计（v2）为后续所有重构与新功能提供**唯一设计基准**，聚焦五大核心诉求：

1. **资产长期保存与零重复复用**：建立内容寻址资产池（CAS）与跨平台云端 ID 映射表，避免大文件物理拷贝膨胀与跨平台重复上传。
2. **多平台模块化与代码复用**：以中立领域模型（Canonical IR）和 Provider 插件协议隔离创作语义与平台方言，合并 Colab H3 / Wan 的重复远程调度底座。
3. **Local-First 零外部数据库依赖**：以本地 SQLite（WAL）为唯一事实来源（SSOT），彻底解除对阿里云 PostgreSQL 的强依赖，防止云端数据库下线或停服导致功能受损；同时结合 **Google Drive Vault** 实现低成本跨机/多人资产共享与 Colab 直读。
4. **开箱即用与仓库轻量化**：实现代码库（Git）与大体积资产彻底解耦，提供 `cineforge doctor` 体检、`cineforge setup` 按需安装与离线便携包，做到新人 `git clone` 后 3 分钟启动拍新片。
5. **极简 Web 状态看板**：明确创作主入口是 Antigravity Agent 对话，Web 端做彻底减法，重构为轻量级 3 页只读优先看板（运行监控 / 资产库 / 项目看片）。

---

## 2. 现状架构审计（基于仓库实证数据）

以下数据均来自 `2026-12-26` 对本仓库、磁盘目录及线上阿里云 PostgreSQL 的实地核验。

### 2.1 代码规模与结构瓶颈

`src/h3studio/` 当前共 **29 个平铺模块 / 20,081 行 Python**，高频修改与核心编排集中在少数超大单体文件：

| 模块 | 行数 | 主要结构问题 |
| :--- | ---: | :--- |
| `character_swap.py` | 1,727 | 混杂任务初始化、遮罩预览、Colab 会话、上传下载与后处理 |
| `cli.py` | 1,624 | 所有领域子命令平铺在单一 Typer 文件 |
| `ui_server.py` | 1,559 | 手写 `ThreadingHTTPServer` 路由，混杂新旧内嵌 `_INDEX_HTML` 与重型写接口 |
| `colab_bridge.py` | 1,306 | Colab CLI 与 Public API 桥接高度膨胀 |
| `wan_remote_payloads.py` | 1,306 | 与 H3 的 `remote_payloads.py`（493 行）大量重复远程引导/下载逻辑 |
| `wan_lora_train.py` | 1,139 | 独立复制一套 Colab 调度与载荷模板 |
| `wan_vace_swap.py` | 1,106 | 独立复制一套 Colab 调度与载荷模板 |
| `pipeline.py` | 1,099 | 多处硬编码 `if backend == "volcengine"` 分支 |

此外，`cost.py`（156 行）、`linter.py`（273 行）和 `models.py`（495 行）中均分散着引擎特判；每接入一个新平台需联动修改 5–7 个文件。

### 2.2 领域模型与引擎割裂

- **Schema 绑死初代 H3**：`src/h3studio/models.py` 中 `backend` 写死 `Literal["colab_h3", "volcengine"]`，`Shot` 顶层平铺 `volc_*`、`blender_depth_*`、`auto_alignment_header` 等私有字段；分辨率上限（`1344x768`）、固定帧率（`24fps`）与 `17k+5` 帧网格被作为全局校验，难以自然表达可灵（最高 45s / 1080p）、Wan2.2（16fps）与 Flow（720p 原生 + 1080p 超分）。
- **Colab 远程底座重复**：MiniMax-H3 与 Wan2.2-Animate / VACE / LoRA 均走 Colab + ComfyUI，却各自维护独立引导、权重拉取、上传、轮询与下载脚本。
- **MCP 引擎游离于平台之外**：可灵（`kling-ai`）、Google Flow（`flow`）、Nano Banana 3（`gemini-media`）目前仅靠 Agent 临时调用 MCP 执行，产出文件、Prompt、远程 ID 与积分消耗未统一进入 Takes 版本池、血缘图与成本账本。
- **一次性脚本散落**：如 `stories/gugugaga_postgrad/build_ffmpeg_cut.py`、`stories/gugugaga_beef_noodles/build_ffmpeg_cut.py`、`stories/king/run_g4_h100_planA.py`、`swaps/editroom_assemble.py` 等可复用逻辑散落在项目目录中。

### 2.3 资产分布与 Git 跟踪现状

- **本地磁盘存在多块孤岛**：`stories/` 约 **1.9 GB**（`gugugaga_beef_noodles` 932M、`king` 506M、`gugugaga_postgrad` 419M 等）、`swaps/` 约 **2.4+ GB**（含 `loras` 2.3G、`raw` 47M、`datasets` 40M 等）、`models/` **2.9 GB**（`Qwen3-TTS-12Hz-1.7B-Base-8bit`）、`douyin_pipeline/` **29M**。
- **IP 库未启用且仍为物理拷贝**：`src/h3studio/library.py` 已定义 `library/catalog.json`，但实际目录仅用到 `library/voices/`（1.4M），且复用时调用 `shutil.copy2` 反复复制文件（例如 `gugugaga_voice_warm_ref.mp4` 已有 3 份重复拷贝）。
- **缺少跨平台云端 ID 绑定**：同一本地角色或音色同步到火山方舟（`asset://<id>` / TOS URL）、可灵（`element_id` / `voice_id`）、Flow（`character_id`）后没有持久化映射，极易重复上传或因本地改图导致云端绑定失真。
- **Git 误跟踪大体积媒体**：`git ls-files` 显示仓库已跟踪 **287 个 `stories/` 文件 + 92 个 `swaps/` 文件**，包含多个 7–22 MB 视频/音频（如 `stories/king/renders/takes/shot_01_15s/take_002.mp4` 22.0 MB、`take_001.mp4` 17.1 MB、`swaps/raw/home_alone2_plaza_full.mp4` 12.0 MB），根因是 `.gitignore` 漏掉了 `stories/*/renders/takes/` 与 `swaps/raw/`。
- **外部工具隐性依赖**：`.agents/run_flow_mcp.sh` 依赖被忽略的 `.tools/flow-mcp/dist/index.js`，新人克隆后无法直接启动 Flow MCP。

### 2.4 现有阿里云 PostgreSQL 实时核验

直连当前配置的阿里云 PG 实例查询表与行数，共 **5 张表 / 166 行数据**：

| 表名 | 当前行数 | 存储内容 | 本地现有副本 |
| :--- | ---: | :--- | :--- |
| `stories` | 10 | Web Studio 扫盘缓存的故事摘要 | `storyboard.json` |
| `render_runs` | 2 | 渲染批次状态与进度 | `.build/render_progress.json` |
| `render_shot_states` | 3 | 单镜渲染耗时与状态 | `.build/render_progress.json` |
| `render_events` | 150 | 渲染过程流水事件 | `full_render.log` / 进度 JSON |
| `review_decisions` | 1 | 审片结论（`keep` / `reroll` 等） | `review/decisions.json` |

**结论**：线上 PG 不含任何资产库、IP、Takes、跨平台 ID 或成本账本，全部数据均已有本地文件副本，切换为 Local-First SQLite 的历史沉没成本接近于 **0**。

### 2.5 前端现状（已完成纯 Python 极简重构）

原 `web/src/` React/Vite/TypeScript 前端曾膨胀至 **8,198 行**（含 `CanvasView.tsx` 1,845 行、`app.css` 1,909 行、`StoryboardView.tsx` 960 行、`AssetsPrevisView.tsx` 759 行、`MonitorView.tsx` 734 行），试图承担重型 IDE 角色，与实际“Agent 对话导演 + 偶尔打开浏览器看资产和 Colab 进度”的需求严重错位。

目前已完成第一阶段去框架重构：**彻底删除 `web/` 目录与 Nginx 双容器配置**，改为纯 Python 实现的极简 3 页看板（`src/h3studio/ui_pages.py` + `src/h3studio/ui_server.py`），零 Node.js、零前端构建、单容器部署。

---

## 3. 总体五层架构与核心设计原则

### 3.1 五大设计原则

1. **Local-First（零外部数据库依赖）**：默认采用本地 SQLite（WAL）+ 本地只读 CAS + 纯文本工程 JSON，断网或任何云数据库停服时 100% 正常工作；Google Drive Vault 仅作为异步共享与冷热备份层。
2. **Asset & Job Centric（以资产与任务为中心）**：任何引擎（直连 API、远程 Colab GPU 或 Agent MCP）的产出均抽象为统一 `Asset` + `GenerationJob` + `AssetLineage`，自动沉淀跨引擎 Takes 对比与真实成本账本。
3. **Canonical IR + Provider Plugin（语义与方言解耦）**：主模型只表达通用的创作意图与资产引用；平台私有参数、约束检查（Linter）和计价逻辑全部封装进对应 Provider 插件。
4. **双入口协同（Agent MCP + Human CLI/Web）**：同时支持由 Antigravity Agent 调用 Skills / MCP 导演并统一入库，以及由用户通过 CLI / Web Studio 监控、检索和验收。
5. **极简只读优先 Web 看板**：Web 端严格克制，只解决“看 Colab/任务进度 + 搜/复制资产 + 看成片切 Take”三大高频动作，绝不堆砌重型编辑器。

### 3.2 五层总体架构图

```mermaid
flowchart TD
    subgraph Entry["1. 双入口交互层 (Human + AI Agent)"]
        CLI["CineForge CLI (分域子命令)"]
        WEB["极简 Web 看板 (纯 Python 3 页 + SSE)"]
        AGENT["Antigravity Agent (Skills + MCP)"]
    end

    subgraph Core["2. 统一领域与编排内核 (cineforge.core / workflows)"]
        IR["Canonical IR (Story / ShotSpec / TaskSpec / EditPlan)"]
        ROUTER["Capability Router & Cost Estimator"]
        ORCH["Workflow Engine (Render / Swap / Audio / Post / Publish)"]
        LINT["Rule Registry (通用规则 + Provider 插件规则)"]
    end

    subgraph Providers["3. 多平台插件适配层 (cineforge.providers)"]
        P_VOLC["Volcengine Adapter (Seedance / Seedream / SeedAudio)"]
        P_COLAB["Colab GPU Runtime (共享 ComfyUI / SSH / HF 底座)"]
        P_H3["MiniMax-H3 Plugin"]
        P_WAN["Wan2.2 Plugin (Animate / VACE / LoRA)"]
        P_EXT["扩展槽位 (Lip-Sync / 新开源模型)"]
        P_MCP["MCP Bridges & Unified Ingest (Flow / Kling / Gemini-Media)"]
        P_COLAB --> P_H3
        P_COLAB --> P_WAN
        P_COLAB --> P_EXT
    end

    subgraph Storage["4. Local-First 资产与状态中枢 (cineforge.assets)"]
        SQLITE["SQLite WAL (data/catalog.db · SSOT)"]
        LCAS["本地只读 CAS (data/blobs/sha256 · 硬链接)"]
        VAULT["RemoteVault (Google Drive CineForge_Vault)"]
        PGOPT["可选扩展 PostgresStore (非必需)"]
        SQLITE -.->|"可选同步/迁移"| PGOPT
        LCAS <-->|"增量 push / pull"| VAULT
        SQLITE <-->|"JSON Manifests"| VAULT
    end

    subgraph Media["5. 公共媒体与分发基础设施 (cineforge.media)"]
        FFMPEG["Media Toolkit (FFmpeg / Pillow / 抽帧 / 质检 / 字幕)"]
        BLENDER["3D Previs (Blender Headless)"]
        AUDIO["Audio Studio (TTS / Demucs / Seed-VC)"]
        PUB["Distribution Adapters (抖音 / 小红书 / 剪映草稿)"]
    end

    Entry --> Core
    Core --> Providers
    Core --> Storage
    Providers --> Storage
    Core --> Media
    Providers --> Media
```

---

## 4. 本地优先资产中枢与 Google Drive Vault 同步架构

### 4.1 本地物理目录布局

通过环境变量 `CINEFORGE_DATA_DIR`（默认 `./data`）将“不可变大文件与数据库”同“轻量工程目录”彻底隔离：

```text
data/                                      # 本地热层核心（不入 Git，整包拷贝即可迁移）
├── catalog.db                             # SQLite (WAL 模式)：唯一事实来源 (SSOT)
├── blobs/
│   └── sha256/ab/cd/<sha256>.<ext>        # 全局唯一只读 (chmod 0444) CAS 对象池
├── models/                                # 本地离线推理权重（Qwen3-TTS 等）
└── loras/                                 # 训练产出的 LoRA 权重（同步登记为 asset）

stories/<story_id>/                        # 轻量故事工程目录（Git 友好）
├── storyboard.json                        # 使用 asset://<asset_id> 或相对视图路径
├── edit_plan.json                         # 声明式后期与预设参数
└── .workspace/                            # 指向 data/blobs/ 的硬链接视图与可重建缓存

jobs/<job_id>/                             # 独立任务工程（换人/换声/混剪，统一收敛原 swaps/）
├── job.json
└── .workspace/
```

**硬链接与防污染策略**：
- **零额外磁盘占用**：素材入库或渲染生成新 Take 时，原件写入 `data/blobs/sha256/ab/cd/<sha256>.<ext>` 并设为 `chmod 0o444`（只读），避免外部工具误改污染源对象；工作区视图优先调用 `os.link()` 建立硬链接。
- **跨盘符兜底**：当 `CINEFORGE_DATA_DIR` 位于外置 SSD 而工程位于内置盘时，捕获 `OSError(errno.EXDEV)` 自动降级为符号链接（symlink）或按需拷贝。
- **原地编辑安全克隆**：确需在工作区原地修改某个资产文件时，在 macOS APFS 上使用 `cp -c`（Copy-on-Write 克隆，写入前 0 字节开销，修改后自动与 CAS 脱离）。
- **一致性校验与灾备**：提供 `cineforge asset verify`（逐一校验磁盘 blob 的 SHA-256 与 `catalog.db` 一致性）与 `cineforge asset export-json`（导出全库可读 JSON 快照）。

### 4.2 SQLite 核心 Schema（完整 DDL）

初始化连接时固定执行：
- `PRAGMA journal_mode = WAL;`（支持宿主机 CLI、Agent 入库脚本与 Web Studio 并发读写）
- `PRAGMA foreign_keys = ON;`
- `PRAGMA busy_timeout = 5000;`

```sql
CREATE TABLE IF NOT EXISTS ip_packs (
    ip_id           TEXT PRIMARY KEY,
    name            TEXT NOT NULL,
    description     TEXT NOT NULL DEFAULT '',
    voice_asset_id  TEXT,
    outro_asset_id  TEXT,
    meta_json       TEXT NOT NULL DEFAULT '{}',
    updated_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS assets (
    asset_id        TEXT PRIMARY KEY,          -- 逻辑 ID，如 char_gugugaga_winter
    kind            TEXT NOT NULL,             -- character|location|prop|voice|lora|keyframe|video_clip|previs|deliverable
    ip_id           TEXT REFERENCES ip_packs(ip_id) ON DELETE SET NULL,
    project_id      TEXT,                      -- 所属 story_id 或 job_id（全局资产可空）
    title           TEXT NOT NULL,
    sha256          TEXT NOT NULL,             -- 指向 data/blobs/sha256/...
    ext             TEXT NOT NULL,             -- 不含或含点的规范扩展名，如 .png/.mp4/.safetensors
    mime_type       TEXT NOT NULL,
    size_bytes      INTEGER NOT NULL DEFAULT 0,
    source_provider TEXT NOT NULL DEFAULT 'local', -- local|volcengine|colab_h3|colab_wan|kling|flow|gemini_media
    media_meta_json TEXT NOT NULL DEFAULT '{}',    -- width,height,duration,fps,has_audio
    semantic_json   TEXT NOT NULL DEFAULT '{}',    -- identity_anchor,wardrobe_lock,must_match_phrases,panel_layout
    sync_tier       TEXT NOT NULL DEFAULT 'hot',   -- hot(默认推Vault)|warm(按需)|local_only(不同步)
    status          TEXT NOT NULL DEFAULT 'verified', -- draft|verified|archived
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_assets_sha256 ON assets(sha256);
CREATE INDEX IF NOT EXISTS idx_assets_kind_ip ON assets(kind, ip_id);
CREATE INDEX IF NOT EXISTS idx_assets_project ON assets(project_id);

CREATE TABLE IF NOT EXISTS asset_platform_bindings (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    asset_id        TEXT NOT NULL REFERENCES assets(asset_id) ON DELETE CASCADE,
    sha256          TEXT NOT NULL,             -- 绑定时的内容哈希；本地改图后自动标记 stale
    provider        TEXT NOT NULL,             -- volcengine|kling|flow|colab_drive|tos
    remote_kind     TEXT NOT NULL,             -- ark_asset|tos_url|kling_element|kling_voice|flow_character|drive_path
    remote_id       TEXT NOT NULL,             -- 如 asset://xxx / element_123 / char_abc
    account_scope   TEXT NOT NULL DEFAULT 'default', -- 区分账号/区域，导出共享包时自动剥离
    extra_json      TEXT NOT NULL DEFAULT '{}',
    expires_at      TEXT,                      -- 临时签名 URL 过期时间
    synced_at       TEXT NOT NULL,
    UNIQUE(asset_id, provider, remote_kind, account_scope)
);
CREATE INDEX IF NOT EXISTS idx_bindings_lookup ON asset_platform_bindings(provider, remote_id);

CREATE TABLE IF NOT EXISTS generation_jobs (
    job_id          TEXT PRIMARY KEY,
    project_id      TEXT,                      -- story_id 或独立 swap job_id
    shot_id         TEXT,
    task_type       TEXT NOT NULL,             -- video_gen|image_gen|char_swap|lora_train|voice_clone|post_mix
    provider        TEXT NOT NULL,             -- volcengine|colab_h3|colab_wan|kling|flow|gemini_media
    model_id        TEXT NOT NULL DEFAULT '',
    status          TEXT NOT NULL,             -- queued|running|succeeded|failed|cancelled
    request_json    TEXT NOT NULL DEFAULT '{}',-- 规范化参数快照（不含密钥与长 base64）
    prompt_hash     TEXT NOT NULL DEFAULT '',
    remote_task_id  TEXT,
    cost_amount     REAL,
    cost_unit       TEXT,                      -- cny|colab_cu|kling_credits|google_credits|usd
    output_asset_id TEXT REFERENCES assets(asset_id) ON DELETE SET NULL,
    error_message   TEXT,
    started_at      TEXT NOT NULL,
    finished_at     TEXT,
    updated_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jobs_project_shot ON generation_jobs(project_id, shot_id);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON generation_jobs(status, updated_at DESC);

CREATE TABLE IF NOT EXISTS asset_lineage (
    child_asset_id  TEXT NOT NULL REFERENCES assets(asset_id) ON DELETE CASCADE,
    parent_asset_id TEXT NOT NULL REFERENCES assets(asset_id) ON DELETE CASCADE,
    job_id          TEXT REFERENCES generation_jobs(job_id) ON DELETE SET NULL,
    relation        TEXT NOT NULL,             -- first_frame|last_frame|ref_image|ref_video|voice_ref|lora|previs_depth|edited_from
    PRIMARY KEY (child_asset_id, parent_asset_id, relation)
);
CREATE INDEX IF NOT EXISTS idx_lineage_parent ON asset_lineage(parent_asset_id);

-- 兼容并统一渲染进度与审片表（承接原 db.py 全部 5 张表能力）
CREATE TABLE IF NOT EXISTS render_runs (
    run_id          TEXT PRIMARY KEY,
    project_id      TEXT NOT NULL,
    job_kind        TEXT NOT NULL DEFAULT 'story_render', -- story_render|char_swap|lora_train|volc_batch
    status          TEXT NOT NULL,
    phase           TEXT NOT NULL DEFAULT '',
    provider        TEXT NOT NULL DEFAULT '',
    gpu_requested   TEXT,
    gpu_name        TEXT,
    vram_gb         REAL,
    effective_quant TEXT,
    current_shot_id TEXT,
    completed_units INTEGER NOT NULL DEFAULT 0,
    total_units     INTEGER NOT NULL DEFAULT 0,
    percent         REAL NOT NULL DEFAULT 0.0,
    message         TEXT NOT NULL DEFAULT '',
    error           TEXT,
    started_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL,
    finished_at     TEXT
);

CREATE TABLE IF NOT EXISTS render_shot_states (
    run_id          TEXT NOT NULL REFERENCES render_runs(run_id) ON DELETE CASCADE,
    shot_id         TEXT NOT NULL,
    status          TEXT NOT NULL,
    provider        TEXT NOT NULL DEFAULT '',
    phase           TEXT NOT NULL DEFAULT '',
    elapsed_sec     REAL NOT NULL DEFAULT 0.0,
    prompt_id       TEXT,
    take_id         TEXT,
    output_asset_id TEXT REFERENCES assets(asset_id) ON DELETE SET NULL,
    message         TEXT NOT NULL DEFAULT '',
    started_at      TEXT,
    finished_at     TEXT,
    updated_at      TEXT NOT NULL,
    PRIMARY KEY (run_id, shot_id)
);

CREATE TABLE IF NOT EXISTS render_events (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id          TEXT NOT NULL REFERENCES render_runs(run_id) ON DELETE CASCADE,
    shot_id         TEXT,
    level           TEXT NOT NULL DEFAULT 'info',
    message         TEXT NOT NULL,
    created_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_run ON render_events(run_id, id DESC);

CREATE TABLE IF NOT EXISTS review_decisions (
    project_id      TEXT NOT NULL,
    shot_id         TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT '',  -- ''|keep|fix_in_post|reroll|rewrite
    note            TEXT NOT NULL DEFAULT '',
    active_take     TEXT,
    active_asset_id TEXT REFERENCES assets(asset_id) ON DELETE SET NULL,
    updated_at      TEXT NOT NULL,
    PRIMARY KEY (project_id, shot_id)
);
```

核心实体关系图：

```mermaid
erDiagram
    ip_packs ||--o{ assets : "groups"
    assets ||--o{ asset_platform_bindings : "syncs_to"
    assets ||--o{ asset_lineage : "derived_from"
    generation_jobs ||--o| assets : "produces"
    generation_jobs ||--o{ asset_lineage : "records"
    render_runs ||--o{ render_shot_states : "tracks"
    render_runs ||--o{ render_events : "logs"
    assets ||--o{ render_shot_states : "outputs"
    assets ||--o{ review_decisions : "selected_as"
```

### 4.3 Repository 抽象与原 PostgreSQL 处置方案

- 在 `src/cineforge/assets/store/protocol.py` 定义统一的 `CatalogStore` 抽象协议（覆盖资产、绑定、任务、血缘、渲染进度、审片结论的 CRUD）。
- **默认唯一主实现**：`SQLiteStore`（读取 `data/catalog.db`），零配置启动、`<1ms` 读写延迟、Docker 中仅需额外挂载 `./data:/app/data` 即可在宿主机 CLI 与容器 Web 间实时共享。
- **原阿里云 PostgreSQL（`src/h3studio/db.py`）处置**：降级为可选扩展 `PostgresStore`；未配置 `DATABASE_URL`、网络中断或未来阿里云 PG 实例被回收时，系统**主链路零感知、零报错、功能 100% 完整**。仅当未来演进至多人同时在线实时协同或分布式云端 Worker 集群时，才通过切换 `CatalogStore` 实现重新启用。

### 4.4 Google Drive Vault（`CineForge_Vault/`）冷热分层同步

#### 铁律：严禁将活跃 `catalog.db` 放进云盘同步目录
Google Drive / iCloud 等异步文件同步盘会与 SQLite WAL 锁产生竞态，极易造成数据库损坏或生成 `catalog (1).db` 冲突副本。此外，Drive File Provider 挂载目录不支持 `os.link()` 硬链接，直接让 FFmpeg 或 Web 后端流式读取易卡顿。

因此必须采用 **“本地热缓存 + Google Drive 不可变资产库”** 分层设计：

```text
Google Drive / CineForge_Vault/            # 权威共享冷/温层（可共享给协作者 & Colab 挂载）
├── blobs/
│   └── sha256/ab/cd/<sha256>.<ext>        # 不可变内容寻址大文件（永不就地修改）
├── manifests/                             # 按实体拆分的纯 JSON 清单（避免单文件写冲突）
│   ├── assets/<asset_id>.json
│   ├── ips/<ip_id>.json
│   ├── stories/<story_id>.json
│   └── jobs/<job_id>.json                 # 仅同步非私密元数据
└── loras/<lora_id>.safetensors            # 软链或同名副本，便于 Colab 直读免重复上传
```

```mermaid
flowchart LR
    subgraph Local["本机工作区 (热层 · 零延迟)"]
        DB["data/catalog.db (SQLite WAL)"]
        LCAS["data/blobs/sha256/... (只读硬链接池)"]
        PROJ["stories/<id>/ & jobs/<id>/"]
        PROJ --> LCAS
        PROJ --> DB
    end

    subgraph GDrive["Google Drive: CineForge_Vault/ (权威共享层)"]
        RCAS["blobs/sha256/ab/cd/<sha256>.<ext>"]
        MAN["manifests/ (独立 JSON 清单)"]
        LORA["loras/ (训练权重)"]
    end

    subgraph Consumers["协作者 / 新设备 / 云端算力"]
        PEER["新电脑: git clone + sync pull"]
        COLAB["Colab GPU: 挂载 Drive 直读 LoRA 与素材"]
    end

    LCAS <-->|"cineforge sync push / pull (按 SHA-256 增量)"| RCAS
    DB <-->|"导出/合并独立 JSON"| MAN
    RCAS --> PEER
    MAN --> PEER
    RCAS --> COLAB
    LORA --> COLAB
```

#### `RemoteVault` 抽象接口与演进实现

```python
class RemoteVault(Protocol):
    def exists(self, rel_path: str) -> bool: ...
    def put_blob(self, sha256: str, ext: str, local_path: Path) -> str: ...
    def get_blob(self, sha256: str, ext: str, dest_path: Path) -> Path: ...
    def list_manifests(self, prefix: str) -> list[str]: ...
    def read_manifest(self, rel_path: str) -> dict[str, Any]: ...
    def write_manifest(self, rel_path: str, data: dict[str, Any]) -> None: ...
```

- **Phase A（默认，零 API 审批）**：`LocalPathVault`——直接读写本机 **Google Drive for Desktop** 挂载目录（macOS 通常为 `~/Library/CloudStorage/GoogleDrive-xxx/My Drive/CineForge_Vault`），仅需在 `.env` 配置一行 `CINEFORGE_VAULT_DIR`。该实现天然同时兼容外置 SSD、NAS 与 SMB 共享目录。
- **Phase D（可选扩展）**：`RcloneVault` 或 `S3CompatibleVault`（复用 `volc_ark.py` 中已有的 AWS SigV4 逻辑对接 TOS / OSS / R2），用于无桌面 Linux / Docker 服务器直连同步。

#### 分层同步策略（防塞爆云盘）

| 数据类型 | `sync_tier` | 默认 `sync push` 行为 | 说明 |
| :--- | :--- | :--- | :--- |
| IP 母版、角色三视图、场景母版、音色参考 | `hot` | 自动推送 | 跨故事与协作者核心复用资产 |
| 训练好的 LoRA 权重、最终交付成片 | `hot` | 自动推送 | 方便 Colab 直读与跨设备交付 |
| 标记为 `keep` 的精选 Takes | `hot` | 自动推送 | 保留关键成片血缘 |
| 中间过程 / 未选中废弃 Takes | `warm` | 仅 `--include-warm` 时推送 | 按需归档，默认节省云盘配额 |
| `.build/`、调试日志、`.env`、个人 `asset_platform_bindings` | `local_only` | **永不同步** | 防密钥泄漏与跨账号云端 ID 串号 |

#### 离线便携打包（无 Drive 场景兜底）

对于不方便共享 Google Drive 目录的外部协作或归档交接，提供便携包命令：

```bash
uv run cineforge pack export --ip gugugaga -o gugugaga.cfpack.zip
uv run cineforge pack export --story gugugaga_postgrad -o postgrad.cfpack.zip
uv run cineforge pack import gugugaga.cfpack.zip
```

导入时自动：① 按 SHA-256 写入本地 `data/blobs/`（已存在直接跳过）；② 合并元数据与血缘至 `data/catalog.db`；③ **自动剥离原导出者的私人 `asset_platform_bindings`**，防止跨账号调用报错。

---

## 5. 多平台引擎插件化与代码复用架构

### 5.1 Canonical IR（中立中间表示）

将 `Shot` 中的引擎专属参数彻底剥离为统一结构 + 可校验插件扩展槽，使新增平台时主模型一行不改：

```python
class ShotInputs(BaseModel):
    first_frame: Optional[str] = None          # 支持 asset://id、相对路径或远程 URI
    last_frame: Optional[str] = None
    ref_images: list[str] = Field(default_factory=list)
    ref_videos: list[str] = Field(default_factory=list)
    audio_ref: Optional[str] = None
    guides: list[GuideAnchor] = Field(default_factory=list)
    depth_video: Optional[str] = None
    mask_points: list[tuple[float, float]] = Field(default_factory=list)

class PromptSpec(BaseModel):
    raw: str = ""
    dialogue: Optional[str] = None
    soundscape: Optional[str] = None
    music: Optional[str] = None                # 默认 None -> 纯净同期声母带

class ShotSpec(BaseModel):
    id: str
    task_type: Literal[
        "t2v", "i2v", "fl2v", "ref2v",
        "char_swap", "video_edit", "lip_sync", "image_gen"
    ]
    prompt: PromptSpec
    duration_sec: float
    aspect: str = "9:16"
    resolution: str = "720p"                   # 480p|720p|1080p|2K|4K
    fps: Optional[int] = None                  # None -> 使用目标 Provider 默认帧率

    inputs: ShotInputs = Field(default_factory=ShotInputs)
    characters: list[str] = Field(default_factory=list)
    location: Optional[str] = None
    chain_from_previous: bool = False
    seed: Optional[int] = None

    # 路由与扩展槽（取代平铺的 volc_* / kling_* / flow_* 字段）
    provider: Optional[str] = None             # None/"auto"|volcengine|colab_h3|colab_wan|kling|flow
    model: Optional[str] = None
    provider_options: dict[str, Any] = Field(default_factory=dict)
```

**向后兼容策略**：IR 加载器内置 `migrate_legacy_storyboard_dict()`，自动将历史 `storyboard.json` 中的 `backend`、`mode`（`t2va`/`fl2va`/`ref2va`）、`volc_*`、`blender_depth_*` 字段无损映射为 `ShotSpec` 与 `provider_options`，旧故事零修改可继续运行。

### 5.2 统一 Provider 协议与 Registry

```python
class ProviderCapabilities(BaseModel):
    provider_id: str                           # volcengine|colab_h3|colab_wan|kling|flow|gemini_media
    execution_mode: Literal["direct_api", "remote_gpu", "mcp_bridge"]
    supported_tasks: set[str]
    max_duration_sec: float
    allowed_aspects: set[str]
    supports_local_real_face: bool             # Seedance 2.x=False(无 asset://)，Colab H3=True
    supports_first_last_frame: bool
    supports_ref_and_fl_together: bool         # Flow / Seedance 普通模式=False
    supports_audio_lip_sync: bool
    supports_ref_voice_binding: bool
    cost_unit: str                             # cny|colab_cu|kling_credits|google_credits|usd

class MediaProvider(Protocol):
    capabilities: ProviderCapabilities
    def check_auth(self) -> AuthStatus: ...
    def validate_task(self, task: TaskSpec, ctx: AssetContext) -> list[Diagnostic]: ...
    def estimate_cost(self, task: TaskSpec) -> CostEstimate: ...
    def build_dry_run(self, task: TaskSpec, ctx: AssetContext) -> dict[str, Any]: ...
    def execute(
        self,
        task: TaskSpec,
        ctx: AssetContext,
        progress: ProgressSink,
    ) -> JobResult: ...
```

**规则收敛（单一事实来源）**：
- 每个 Provider 插件自行声明 `capabilities`、计价表（替换散落的 `cost.py` 常量）和专属 Lint 规则（如 H3 的零负面词、禁奇幻特效眼规则归入 `providers/colab/minimax_h3.py`）；
- 新增 `cineforge route` 命令基于 Provider Registry 执行确定性过滤与成本对比，并可校验/同步 `.agents/skills/video-engine-router/SKILL.md` 能力表，彻底解决“文档写一套、代码跑一套”。

### 5.3 三种平台接入形态（不强行逆向造轮子）

1. **Direct API Provider（HTTP 直连）**
   - 代表：`volcengine`（Seedance / Seedream / SeedAudio，含 TOS Presign）。
   - 后续若开通可灵开放平台 API 或其他官方 HTTP API，直接新增同构适配器即可。
2. **Shared Remote GPU Runtime（共享 Colab 算力底座）**
   - 将现有 `colab_bridge.py` + `remote_payloads.py` + `wan_remote_payloads.py` 中高度重复的 **~40% 通用逻辑**下沉至 `providers/colab/comfy_runner.py`：
     - 会话申请、网页活跃实例零等待接管、热机零重载接力与 `stop --all` 防泄漏保护；
     - ComfyUI 环境引导与声明式 HuggingFace 权重拉取（**支持挂载 Google Drive 直读 LoRA 与输入素材**）；
     - 文件上传、进度解析、产物回传与异常收尾。
   - 业务模型（`minimax_h3`、`wan_animate`、`wan_vace`、`wan_lora` 及未来待接入的音频驱动口型模型）仅需编写约 **200–300 行插件**（声明权重清单 + ComfyUI 图构建 + 后处理钩子）。
3. **MCP-Bridged & Unified Ingest（面向 Flow / Kling / Gemini-Media / EditRoom）**
   - **短期（立刻见效）**：继续由 Antigravity Agent 调用现有 MCP 执行生成，平台提供统一入库命令与约束协议：
     ```bash
     uv run cineforge asset ingest <path> --kind character --provider gemini_media --model nano-banana-3 --cost 0.04 --cost-unit usd
     uv run cineforge take import <path> --project <story_id> --shot shot_03 --provider kling --model kling-v4.5 --remote-id <task_id> --cost 15 --cost-unit kling_credits
     uv run cineforge asset bind <asset_id> --provider flow --remote-kind flow_character --remote-id <char_id>
     ```
     确保 Agent 每次调外部 MCP 生成的定稿素材都进入 `data/blobs/`、`catalog.db`、Takes 对比池与成本账本。
   - **中期（自动化编排）**：对本地 stdio MCP（`.agents/run_flow_mcp.sh`、`.agents/run_gemini_mcp.sh`），在 Python 侧封装薄层 `MCPToolAdapter`，使 CLI 与工作流也能直接按统一 `MediaProvider` 接口调度。

### 5.4 目标代码包目录结构

采用 `src/cineforge/` 层次化分包；迁移期间通过 `pyproject.toml` 入口与 `src/h3studio/` 轻量 re-export shim 保持既有命令与测试平滑兼容：

```text
src/cineforge/
├── core/                      # 纯领域模型与接口契约（零外部 IO 依赖）
│   ├── ir.py                  # Story / ShotSpec / TaskSpec / EditPlan + 旧版兼容迁移
│   ├── capabilities.py        # ProviderCapabilities / RouteQuery / RouteRecommendation
│   ├── diagnostics.py         # 统一 Error / Warning / LintFinding
│   └── config.py              # 环境变量、密钥、CINEFORGE_DATA_DIR / VAULT_DIR 解析
├── assets/                    # Local-First 资产与血缘中枢
│   ├── cas.py                 # 只读 SHA-256 对象池 + 硬链接/EXDEV 降级
│   ├── registry.py            # Asset / IPPack / Voice / LoRA 增删改查与 ingest
│   ├── bindings.py            # 跨平台云端 ID 映射与哈希失鲜检测
│   ├── takes.py               # 跨引擎非破坏式 Takes 池与 A/B 对比拼图
│   ├── pack.py                # 离线 .cfpack.zip 导出/导入
│   ├── vault/
│   │   ├── protocol.py        # RemoteVault 接口
│   │   ├── local_path.py      # Google Drive for Desktop / NAS / 外置盘实现
│   │   └── sync.py            # 增量 push/pull 与 Manifest 合并
│   └── store/
│       ├── protocol.py        # CatalogStore 接口
│       ├── sqlite.py          # 默认主实现（data/catalog.db · WAL）
│       └── postgres.py        # 可选扩展（从原 db.py 迁入）
├── providers/                 # 多平台插件层（新平台 = 新增一个子包）
│   ├── base.py                # MediaProvider 协议
│   ├── registry.py            # 注册中心与能力汇总
│   ├── router.py              # 确定性选型与成本估算
│   ├── volcengine/            # Seedance / Seedream / SeedAudio + TOS
│   ├── colab/
│   │   ├── bridge.py          # Colab CLI / Public API 生命周期保护
│   │   ├── comfy_runner.py    # 共享 ComfyUI 引导/拉模/传参/进度/下载
│   │   ├── minimax_h3.py      # H3 图构建 + H3 Lint 规则
│   │   ├── wan_animate.py     # Wan2.2-Animate 插件
│   │   ├── wan_vace.py        # Wan2.2-VACE 插件
│   │   └── wan_lora.py        # Wan LoRA 训练插件
│   └── mcp_bridges/           # Flow / Kling / Gemini-Media 桥接与入库映射
├── workflows/                 # 可复用端到端编排管线
│   ├── story_render.py        # 多引擎混编分镜渲染 + 续拍 + 质检
│   ├── char_swap.py           # 视频换人/换声工作流
│   ├── post_edit.py           # 声明式剪辑预设（如 hook_and_outro，吸收散落脚本）
│   ├── warm_relay.py          # 热机零重载接力
│   └── publish.py             # 抖音等分发打包桥
├── media/                     # 无状态底层媒体能力库
│   ├── ffmpeg.py              # 抽帧、探测、拼接、封装、响度均衡
│   ├── imaging.py             # EXIF 归一化、审片拼图、接缝对比图、智能选封面
│   ├── blender_previs.py      # 本地无界面 Blender 3D 预演
│   ├── audio_studio.py        # 本地 TTS / Demucs / Seed-VC / 字幕
│   └── review.py              # 渲染后视觉质检
├── api/                       # 极简纯 Python Web 看板与后端 API（承接 ui_pages.py / ui_server.py）
│   ├── app.py                 # 轻量路由 / FastAPI + SSE + Range 206
│   ├── pages.py               # 纯 Python HTML/CSS/原生 JS 极简 3 页模板
│   └── routes/                # overview.py / jobs.py / assets.py / projects.py / media.py
└── cli/                       # 分域 Typer 子命令组（替换 1,624 行单文件）
    ├── main.py                # story / asset / sync / pack / render / swap / doctor / ui ...
    └── ...
```

### 5.5 后期模板化（消灭一次性脚本）

将 `stories/gugugaga_postgrad/build_ffmpeg_cut.py` 与 `stories/gugugaga_beef_noodles/build_ffmpeg_cut.py` 中反复出现的高频动作沉淀为 `workflows/post_edit.py` 声明式预设（例如 `preset: "hook_and_outro"`）：
- 从正片指定高潮区间无损截取片头黄金冷开场（Cold-Open Hook）；
- 可选短黑场回溯转场 + 尾部 `0.8s` 音画同步温暖淡出；
- 拼接 `ip_pack.outro_asset_id` 通用片尾，自动输出独立 Hook 切片与完整纯净同期声母带。

---

## 6. 极简 3 页 Web 看板重构设计

### 6.1 定位与明确减法清单

**核心定位**：Antigravity 对话负责导演创作，Web 端只做一个**纯 Python 实现的极简、轻快、只读优先的制片状态看板 + 资产浏览器**（零 Node.js / 零前端构建 / 单容器部署）。

已执行与持续收敛的减法清单：
- **已删除**原 `web/` React/Vite/TypeScript 前端工程（含 1,845 行 `CanvasView.tsx`）与 `docker-compose.yml` 中的 Nginx `frontend` 容器；
- **已移除** `src/h3studio/ui_server.py` 中遗留的旧版内嵌 `_INDEX_HTML` 与重型前端依赖；
- **页面收敛**为 3 个清爽 Tab（`运行监控` / `项目资产` / `项目看片`），采用原生暗色配色与 `<dialog closedby="any">` 预览弹窗（含 Safari 回退），不再维护复杂分镜提示词检查器、在线 `edit_plan.json` 编辑器与 PG 状态面板。

**当前落地形态**：`src/h3studio/ui_pages.py`（纯 Python 输出自包含 HTML/CSS/原生 JS，零外部 CDN）+ `src/h3studio/ui_server.py`（新增 `GET /api/workspace/assets` 与 `GET /api/workspace/media/<rel>` 安全媒体流）；后续 Phase C 将随 `api/` 分包平滑接入 SQLite/CAS。

### 6.2 新版 3 页信息架构

```mermaid
flowchart LR
    BAR["顶部常驻状态条: 活跃 Colab GPU 计数(防漏关烧CU) · 本地资产总数 · Google Drive Vault 同步状态"]
    BAR --> TAB1["1. 运行监控 (Jobs & Colab)"]
    BAR --> TAB2["2. 资产库 (Assets)"]
    BAR --> TAB3["3. 项目看片 (Projects)"]
```

1. **顶部常驻状态条**（永远可见，极窄单行）
   - 活跃 Colab GPU 实例提示（例如 `0 实例运行（未计费）` 或醒目橙色 `G4 运行中 · 18m`）；
   - 本地 `catalog.db` 资产总数；
   - Google Drive Vault 状态（未配置 / 已挂载 / 待同步 N 项）。
2. **Tab 1 — 运行监控（`Jobs & Colab`）**
   - **Colab GPU 状态卡片**：实时显示活跃会话名、GPU 型号与运行时长，防止忘记停机烧 CU。
   - **进行中任务列表**：统一展示所有任务类型（Story 渲染 / Wan 换人 / LoRA 训练 / Seedance），仅保留“项目名 + 引擎/GPU + 进度条（如 `4/12 镜 · 33%`）+ 已耗时 + 当前阶段”。
   - **折叠式实时日志**：默认收起，点击展开最后 50 行 SSE 实时日志。
   - **最近任务历史**：最近 20 条记录表格（状态红/绿标签、产物数、耗时、估价/实耗）。
3. **Tab 2 — 资产库（`Assets`）**
   - **单行筛选栏**：关键词搜索 + 类型标签（`全部` / `角色` / `场景` / `音色` / `LoRA` / `视频` / `成片`）+ IP/项目下拉筛选。
   - **清爽媒体网格**：图片直接缩略图预览，音视频点击即播；每张卡片仅显示“标题 + 来源平台徽标（`H3`/`Seedance`/`Flow`/`Kling`/`Nano Banana`）+ Vault 同步状态小图标”。
   - **核心效率按钮**：**一键复制 `asset://<asset_id>`（或本地路径）**，直接粘贴回对话让 Agent 复用。
4. **Tab 3 — 项目看片（`Projects`）**
   - 统一收口 `stories/` 与 `jobs/`（原 `swaps/`）；
   - **上方**：最新成片播放区（Range 206 秒拖播放）；
   - **下方**：极简分镜网格（视频缩略播放、时长、来源引擎标签；若存在多个 Takes，仅提供一个简洁下拉框切换预览）。

### 6.3 极简后端 API 契约

| 方法与路径 | 说明 |
| :--- | :--- |
| `GET /api/overview` | 顶部状态条摘要（活跃 Colab 实例数、资产总数、Vault 状态、进行中任务数） |
| `GET /api/jobs` | 进行中与最近历史任务列表（支持 `?status=&limit=`） |
| `GET /api/jobs/stream` | SSE 实时流，推送 `render_runs` 变更、Colab 状态与最新日志行 |
| `GET /api/assets` | 全局资产检索（支持 `?q=&kind=&ip=&project=&provider=`） |
| `GET /api/projects` | 统一返回所有故事与独立任务项目列表 |
| `GET /api/projects/{id}` | 单项目详情（成片列表、分镜列表、各镜 Takes 与关联资产） |
| `GET /media/blob/{sha256}` | 按 CAS 哈希安全直出媒体文件，支持 HTTP `Range`（`206 Partial Content`），天然杜绝目录穿越 |

---

## 7. 开箱即用与仓库治理规范

### 7.1 Git 与大体积资产彻底解耦

完善 `.gitignore`，补齐以下遗漏项：
- `data/`（本地 `catalog.db`、`blobs/`、`models/`、`loras/`）
- `stories/*/renders/takes/`
- `swaps/raw/`、`swaps/datasets/`、`swaps/loras/`、`swaps/*/renders/`、`swaps/*/review/`
- 个人运行态缓存与凭据（维持 `.env`、`douyin_pipeline/logs/` 等现有忽略规则）

> **说明**：对历史上已误跟踪的 287 个 `stories/` 文件与 92 个 `swaps/` 文件，应在资产迁入本地 CAS + Google Drive Vault 校验无误后，再通过 `git rm --cached`（或必要时新仓库瘦身）移除跟踪，**严禁在未完成备份校验前删除任何文件**。瘦身后 Git 仓库仅保留源代码、前端、Skills/规范、`.env.example` 与 `<1 MB` 的最小示例工程（`examples/starter/`）。

### 7.2 `cineforge doctor` 一键体检

提供零副作用的环境变量与工具链自检命令，明确区分**核心必需项**与**按需可选项**：

- **核心必需项**：Python `>=3.12`、`uv`、`ffmpeg` / `ffprobe`、本地 `data/catalog.db` 可写性。
- **可选平台项**（未配置仅提示“未启用”，**绝不阻塞**其他已配置平台）：
  - `volcengine`（检查 `ARK_API_KEY`）
  - `colab_h3` / `colab_wan`（非阻塞检查 `auth-status` 与 `COLAB_QUOTA_PROJECT`）
  - `gemini-media`（检查 `GEMINI_API_KEY` 与 `npx`）
  - `flow`（检查 `.tools/flow-mcp/dist/index.js` 是否已构建）
  - `vault`（检查 `CINEFORGE_VAULT_DIR` 是否存在且可读写）
  - `blender`（检查 Blender 可执行文件路径）
  - `audio`（检查本地 `models/Qwen3-TTS-*` 是否已下载）

### 7.3 `cineforge setup <component>` 脚本化自举

将本机隐性安装步骤脚本化，消除跨机器手工踩坑：
- `cineforge setup flow`：自动克隆/拉取并构建 `.tools/flow-mcp`；
- `cineforge setup audio-models`：按需下载 `Qwen3-TTS-12Hz-1.7B-Base-8bit` 至 `data/models/`；
- `cineforge setup vault`：初始化 Google Drive `CineForge_Vault/` 标准子目录结构。

### 7.4 新人 `git clone` 两条标准上手路径

- **路径 A：仅拍自己的新片（零资产依赖，3 分钟启动）**
  ```bash
  git clone <repo> && cd cineforge
  uv sync
  cp .env.example .env          # 仅填写自己要使用的平台 Key，其余留空
  uv run cineforge doctor       # 查看可用引擎状态
  uv run cineforge ui           # 自动建空 data/catalog.db 并打开极简看板
  ```
- **路径 B：复用已有 IP 资产 / 接手半成品项目**
  1. 共享者将 Google Drive `CineForge_Vault/` 授权给新人（或发送 `.cfpack.zip` 离线包）；
  2. 新人在 `.env` 设置 `CINEFORGE_VAULT_DIR=<本机挂载路径>`；
  3. 执行 `uv run cineforge sync pull --ip gugugaga`（或 `pack import <file>.cfpack.zip`），自动增量拉取关联 Blobs 并重建本地 `data/catalog.db`（自动过滤他人私密绑定 ID）。

---

## 8. 分阶段零破坏演进路线图（Phase A → Phase D）

每个阶段均要求保持现有 `uv run --no-sync pytest -q` 全绿且在途故事不受影响，按投资回报率（ROI）从高到低依次推进：

| 阶段 | 核心目标 | 关键交付物 | 兼容与安全策略 | 验证标准 |
| :--- | :--- | :--- | :--- | :--- |
| **Phase A**<br>*(最高 ROI · 先行)* | 落地 Local-First 资产中枢、Google Drive Vault 与开箱体检 | `assets/cas.py`（只读硬链接）、`assets/store/sqlite.py`（WAL + 完整 DDL）、`assets/bindings.py`、`assets/vault/local_path.py` + `sync.py`、`assets/pack.py`、`cineforge asset / sync / pack / doctor`；同步在 `AGENTS.md` 约定 MCP 产出入库协议 | **不删旧文件、不动现有 PG**：先做存量 `stories/` / `swaps/` / `library/` 幂等导入与哈希校验；PG 自动降级为可选扩展 | ① 断网且无 `DATABASE_URL` 时完整读写资产/血缘/绑定；② `sync push` → 另目录 `sync pull` 字节一致且无私人绑定泄漏；③ `cineforge asset verify` 全通过；④ `pytest -q` 全绿 |
| **Phase B**<br>*(解耦扩展层)* | 统一多平台 Provider 协议并合并 Colab 底座 | `core/ir.py`（含旧版 `storyboard.json` 自动迁移）、`providers/base.py` + `registry.py` + `router.py`、`providers/colab/comfy_runner.py` 合并 H3 / Wan-Animate / Wan-VACE / Wan-LoRA 公共执行层 | 保留 `h3studio` 包名 re-export 兼容层与原有 CLI 参数别名；旧故事无需改写 `storyboard.json` 即可校验与 dry-run | ① 现有各故事 `validate` 与 `--dry-run` 产出语义一致；② 新增模拟 Provider 插件无需改动内核代码即可出现在 `route` / `doctor` / `dry-run`；③ 重复代码量显著下降 |
| **Phase C**<br>*(后端收敛与模块拆分)* | 纯 Python 看板对接 SQLite/CAS + API/CLI 拆分 + 后期预设 | 将已落地的纯 Python 3 页看板（`ui_pages.py` + `ui_server.py`）接入 SQLite/CAS（`/media/blob/{sha256}` Range 206）；拆分 `api/` 与 `cli/` 子命令组；沉淀 `workflows/post_edit.py` 预设（如 `hook_and_outro`） | 单容器 Docker Compose 已就绪（后续增加 `./data:/app/data` 挂载），零 Node.js / 零前端构建，移除对 `DATABASE_URL` 的依赖说明 | ① 看板准确实时展示活跃 Colab GPU 状态、SSE 任务进度、CAS 资产检索复制与 Take 切换；② `docker compose` 无 PG 单容器启动成功；③ `cli/` 与 `api/` 模块边界清晰 |
| **Phase D**<br>*(可选进阶)* | 自动化云端协作与性能加速 | `RcloneVault` / `S3CompatibleVault`（无桌面服务器同步）；`mcp_bridges/` Python 直连本地 Flow / Gemini MCP；Colab `comfy_runner.py` 原生挂载 Drive 直读 LoRA 与大体积素材 | 纯增量可选特性，不影响 Local-First 默认链路 | ① Colab 从 Drive 直读 LoRA 省去重复 SSH 上传耗时；② `git rm --cached` 安全瘦身历史大媒体（仅在 Vault 全量校验完成后执行） |

---

## 9. 决策记录摘要（ADR 备查）

| 决策项 | 选定方案 | 放弃方案及原因 |
| :--- | :--- | :--- |
| 元数据主存储 | **本地 SQLite（WAL）作为 SSOT** | 放弃强依赖阿里云 PG：现有 PG 仅 166 行镜像数据，强绑定会引入停服与开箱门槛 |
| 资产大文件共享 | **本地只读 CAS（硬链接）+ Google Drive Vault** | 放弃直接将活跃 SQLite 放进云盘（会锁损坏）与直接塞进 Git（仓库迅速膨胀至数 GB） |
| 跨平台云端 ID | **独立 `asset_platform_bindings` 表 + `sha256` 失鲜校验** | 放弃写进 `storyboard.json`：私人账号 ID 会污染共享工程并导致改图后误复用旧绑定 |
| 多平台接入策略 | **Direct API + 共享 Colab Runner + MCP 桥接统一入库** | 放弃强行逆向所有网页端 API：尊重官方/MCP 边界，稳定且零封号风险 |
| Web 前端技术栈与定位 | **纯 Python 实现的极简 3 页看板（运行监控 / 项目资产 / 项目看片）** | 放弃 React/Vite/Nginx 与 8,198 行重型无限画布：创作主界面是 Agent 对话，纯 Python 零构建、单容器、极易维护 |
