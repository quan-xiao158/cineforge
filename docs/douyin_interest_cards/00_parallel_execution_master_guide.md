# 抖音个人页作品（兴趣卡 + 兴趣卡落地页）五窗口并行开发总控手册

> **对标已验证爆款基线**：`/Users/quanxingxiao/workspace/douyin-cards/midnight-bbq-stall/`（《深夜滋滋烤串摊》）  
> **目标**：支持同时开启 **5 个独立终端 / Agent 窗口**，零目录冲突、零限流撞车、高标准并行交付 5 款爆款潜质的抖音个人页作品（兴趣卡 + 兴趣卡落地页一体交付）。

---

## 一、五窗口任务分配与物理隔离总表

**核心隔离铁律**：5 个窗口**严禁**共用同一个沙箱项目 ID 或同一个本地工程目录。所有拉取后的独立工程统一存放在 `/Users/quanxingxiao/workspace/douyin-cards/<独立工程目录名>/`，而本目录下的 5 份规格文档作为各窗口的**唯一需求与施工蓝图**。

| 窗口编号 | 作品名称 | 卡片顶栏推荐标题（前缀 + 后缀） | 宿主底部按钮 | 独立本地工程目录（`pull` 目标路径） | 对应规格说明书 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **窗口 1** | **夜市脆皮煎饼摊** | `夜市煎饼` + `香菜攻防战` | `出摊摊饼` | `/Users/quanxingxiao/workspace/douyin-cards/night-jianbing-stall` | `docs/douyin_interest_cards/01_night_jianbing_stall.md` |
| **窗口 2** | **围炉煮茶冬日局** | `围炉煮茶` + `冬日烤物局` | `生火煮茶` | `/Users/quanxingxiao/workspace/douyin-cards/winter-tea-stove` | `docs/douyin_interest_cards/02_winter_tea_stove.md` |
| **窗口 3** | **村口老式爆米花** | `童年摇炉` + `爆米花挑战` | `摇炉开炸` | `/Users/quanxingxiao/workspace/douyin-cards/vintage-popcorn-popper` | `docs/douyin_interest_cards/03_vintage_popcorn_popper.md` |
| **窗口 4** | **暴打手打柠檬茶** | `暴打柠檬` + `深夜手摇摊` | `开档暴锤` | `/Users/quanxingxiao/workspace/douyin-cards/smash-lemon-tea` | `docs/douyin_interest_cards/04_smash_lemon_tea.md` |
| **窗口 5** | **咕咕嘎嘎一碗牛大** | `一碗牛大` + `拉面小神童` | `开馆下面` | `/Users/quanxingxiao/workspace/douyin-cards/gugugaga-beef-noodles` | `docs/douyin_interest_cards/05_gugugaga_beef_noodles.md` |

---

## 二、五窗口一键启动指令（复制即用）

开启 5 个窗口后，分别将下面对应的提示词粘贴到各窗口即可独立全闭环推进：

- **窗口 1 启动词**：
  > 请先阅读 `/Users/quanxingxiao/.agents/skills/douyin-interest-card-cli/SKILL.md`、`/Users/quanxingxiao/.gemini/antigravity/worktrees/cineforge/barbecue_douyin_interest_card/docs/douyin_interest_cards/00_parallel_execution_master_guide.md` 与 `/Users/quanxingxiao/.gemini/antigravity/worktrees/cineforge/barbecue_douyin_interest_card/docs/douyin_interest_cards/01_night_jianbing_stall.md`（并参考已验证工程 `/Users/quanxingxiao/workspace/douyin-cards/midnight-bbq-stall/DESIGN.md`），严格遵守五窗口并行限流协议，在 `/Users/quanxingxiao/workspace/douyin-cards/night-jianbing-stall` 新建并完整交付《夜市脆皮煎饼摊》个人页作品（含兴趣卡、兴趣卡落地页、全套生图抠图转存、截图验收、7 维审美评审、过审封面与基础资料配置）。

- **窗口 2 启动词**：
  > 请先阅读 `/Users/quanxingxiao/.agents/skills/douyin-interest-card-cli/SKILL.md`、`/Users/quanxingxiao/.gemini/antigravity/worktrees/cineforge/barbecue_douyin_interest_card/docs/douyin_interest_cards/00_parallel_execution_master_guide.md` 与 `/Users/quanxingxiao/.gemini/antigravity/worktrees/cineforge/barbecue_douyin_interest_card/docs/douyin_interest_cards/02_winter_tea_stove.md`（并参考已验证工程 `/Users/quanxingxiao/workspace/douyin-cards/midnight-bbq-stall/DESIGN.md`），严格遵守五窗口并行限流协议，在 `/Users/quanxingxiao/workspace/douyin-cards/winter-tea-stove` 新建并完整交付《围炉煮茶冬日局》个人页作品（含兴趣卡、兴趣卡落地页、全套生图抠图转存、截图验收、7 维审美评审、过审封面与基础资料配置）。

- **窗口 3 启动词**：
  > 请先阅读 `/Users/quanxingxiao/.agents/skills/douyin-interest-card-cli/SKILL.md`、`/Users/quanxingxiao/.gemini/antigravity/worktrees/cineforge/barbecue_douyin_interest_card/docs/douyin_interest_cards/00_parallel_execution_master_guide.md` 与 `/Users/quanxingxiao/.gemini/antigravity/worktrees/cineforge/barbecue_douyin_interest_card/docs/douyin_interest_cards/03_vintage_popcorn_popper.md`（并参考已验证工程 `/Users/quanxingxiao/workspace/douyin-cards/midnight-bbq-stall/DESIGN.md`），严格遵守五窗口并行限流协议，在 `/Users/quanxingxiao/workspace/douyin-cards/vintage-popcorn-popper` 新建并完整交付《村口老式爆米花》个人页作品（含兴趣卡、兴趣卡落地页、全套生图抠图转存、截图验收、7 维审美评审、过审封面与基础资料配置）。

- **窗口 4 启动词**：
  > 请先阅读 `/Users/quanxingxiao/.agents/skills/douyin-interest-card-cli/SKILL.md`、`/Users/quanxingxiao/.gemini/antigravity/worktrees/cineforge/barbecue_douyin_interest_card/docs/douyin_interest_cards/00_parallel_execution_master_guide.md` 与 `/Users/quanxingxiao/.gemini/antigravity/worktrees/cineforge/barbecue_douyin_interest_card/docs/douyin_interest_cards/04_smash_lemon_tea.md`（并参考已验证工程 `/Users/quanxingxiao/workspace/douyin-cards/midnight-bbq-stall/DESIGN.md`），严格遵守五窗口并行限流协议，在 `/Users/quanxingxiao/workspace/douyin-cards/smash-lemon-tea` 新建并完整交付《暴打手打柠檬茶》个人页作品（含兴趣卡、兴趣卡落地页、全套生图抠图转存、截图验收、7 维审美评审、过审封面与基础资料配置）。

- **窗口 5 启动词**：
  > 请先阅读 `/Users/quanxingxiao/.agents/skills/douyin-interest-card-cli/SKILL.md`、`/Users/quanxingxiao/.gemini/antigravity/worktrees/cineforge/barbecue_douyin_interest_card/docs/douyin_interest_cards/00_parallel_execution_master_guide.md` 与 `/Users/quanxingxiao/.gemini/antigravity/worktrees/cineforge/barbecue_douyin_interest_card/docs/douyin_interest_cards/05_gugugaga_beef_noodles.md`（并参考已验证工程 `/Users/quanxingxiao/workspace/douyin-cards/midnight-bbq-stall/DESIGN.md`），严格遵守五窗口并行限流协议，在 `/Users/quanxingxiao/workspace/douyin-cards/gugugaga-beef-noodles` 新建并完整交付《咕咕嘎嘎一碗牛大》个人页作品（含兴趣卡、兴趣卡落地页、全套生图抠图转存、截图验收、7 维审美评审、过审封面与基础资料配置）。

---

## 三、五窗口并发防撞车与限流硬约束（极其重要 · 5 窗口必守）

当同一台机器、同一个抖音创作者账号同时跑 5 个窗口时，存在 **4 个共享资源瓶颈**，每个窗口的 Agent 必须严格按以下规约执行：

### 1. 全局 CLI 升级锁规约
- 开工第一步只执行只读检查：`interest-card-cli upgrade --check --json`。
- 若 `data.updateAvailable === false`，**严禁**执行 `upgrade`（避免 5 个进程同时覆写全局 npm 包与 `~/.agents/skills/` 引发文件损坏）。
- 若恰好遇到新版本发布（`updateAvailable === true`），仅允许在 **1 个窗口** 执行一次 `interest-card-cli upgrade --json`，其余窗口重新 `--check` 确认已是最新后再继续。

### 2. 同账号 `transfer-file` 转存配额分摊协议（防 HTTP 429 集体熔断）
- 平台硬限制：**同一账号所有工程与进程合计每 60 秒最多 48 次 `transfer-file`**。
- **五窗口并行配额分摊公式**：
  - 单窗口**绝对禁止并发上传**，必须逐个文件串行执行 `interest-card-cli transfer-file .tmp/<file>.png --json`。
  - **强制降频间隔**：在五窗口并行模式下，单窗口每完成一次 `transfer-file` 后，若该次命令本身耗时不足 7 秒，**必须补足间隔至相邻两次请求起始时间 `>= 7.0 秒`**（5 个窗口理论峰值 `5 × (60 / 7) ≈ 42.8 次/分钟 < 48 次/分钟`，确保 5 窗口全速并行也 0 概率触发 429）。
  - **合图生图 + 精简切片**：统一效仿《深夜滋滋烤串摊》的「四宫格×2（8 格合图）」「五等分联排合图」策略，既减少生图调用次数、保证画风与尺寸 100% 像素级对齐，又把每张卡的最终转存切片总数控制在 **22–32 张**以内（约 3 分钟稳妥传完）。
  - 万一收到 `CARD_RATE_LIMITED`（HTTP 429）：立刻停止该窗口整批上传，严格等待 `details.retryAfterSeconds + 5` 秒（未返回则等 65 秒），恢复后将间隔拉长至 `10 秒`；连续第二次限流立即停下汇报创作者。

### 3. 新建项目并发与配额保护
- 5 个窗口启动时间建议自然错开 **10–15 秒** 执行 `interest-card-cli create --blank --caller-agent=antigravity --json`，避免同一毫秒抢占沙箱初始化队列。
- 若某窗口返回 `CARD_CREATE_NOT_ALLOWED`（例如创作者账号草稿箱未发布项目数触及平台上限），**严禁重试 `create`**，立即将 `data.reason` 与已有项目列表汇报创作者清理闲置空卡后再续跑。

### 4. 本地生图双通道与浏览器沙箱互不干扰
- **生图通道**：优先调用窗口自带的 `image-generator` 子代理；若单图连续失败 2 次，可调用 CineForge 仓库已配好的 Nano Banana 3 命令兜底（在 `/Users/quanxingxiao/.gemini/antigravity/worktrees/cineforge/barbecue_douyin_interest_card` 下执行 `uv run cineforge generate-keyframe --provider gemini --model nano-banana-3 --aspect <比例> --size 2K --prompt "<Prompt>" --out <目标.tmp绝对路径>`，生成前先跑一次 `uv run cineforge gemini-status`）。
- **沙箱浏览器验收隔离**：`interest-card-cli browser ...` 运行在**各自项目绑定的远端沙箱容器内**，但必须在各自独立拉取的工程根目录（含各自 `.dycard/project.json`）下执行，用完立即 `interest-card-cli browser close`，**严禁开启后台常驻 `interest-card-cli sync`**（5 个常驻 `sync` 会同时占满 5 台活跃沙箱资源，一律使用按需 `push`）。

---

## 四、公共架构基线与爆款质量红线（对标《深夜滋滋烤串摊》）

5 款作品全部沿用已验证跑通、加载最快、审核最稳的**纯客户端个人页作品黄金架构**：

1. **合规准入 100% 净土**：
   - 5 款全部属于纯正「街巷烟火美食手作 + 模拟经营休闲挑战」，零金融、零医疗、零算命占卜、零博彩押注、零陌生人社交 UGC、零真实商品下单导流、零站外引流。游戏内金币/铜钱仅为纯单机升级积分，不可充值、不可交易、不可兑换。
2. **零后端纯客户端闭环**：
   - 工程拉取并改名后，阅读工程内已安装的 `douyin-interest-card-generate`、`douyin-interest-card-capability`、`douyin-interest-card-design`、`douyin-interest-card-optimize` 及个人页作品差异文档。
   - 顶层配置个人页作品形态与纯客户端无服务端部署模式，不请求任何外部第三方接口，不使用网页容器组件，不手改工程受控打包校验脚本。
   - 跨端数据同步**仅通过唯一跳转入口的 URL 查询参数**（如 `?from=card&score=96&title=god&...`）完成；双端使用各自独立的本地存储键持久化战绩、金币、升级、图鉴与称号墙，并对所有入参与读档做严格边界校验与默认值兜底。
3. **兴趣卡（卡面）交互与两档自适应铁律**：
   - **纯点按交互**：卡面所有操作仅限点击触发（`onClick` / `onTap`），**严禁滑动、拖拽、长按、滚动容器**（彻底避免与抖音信息流上下划屏手势冲突）。
   - **宿主边界严明**：宿主壳已负责展示顶部标题与底部行动按钮，卡内**绝不重复绘制主标题与宿主底部按钮**；卡面内任何状态下通往兴趣卡落地页的入口**恰好只有 1 个**（未结算时位于顶部细窄 HUD 右侧胶囊，结算态隐藏顶部胶囊、改由结算层主按钮承担），且补齐预加载调用提升秒开体验。
   - **两档高度自适应**：实测容器高度同时完美适配 **小档 `343×300`**（紧凑无溢出，结算采用**左图右文**）与 **中档 `370×442`**（主视觉等比放大吃满余高无空带，结算采用**上图下文 + 本局明细小结**）。
   - **动效高性能约束**：卡面动效仅使用 `transform` 与 `opacity`，绝不触发布局重排；不使用原生 HTML 标签或内联矢量标签，所有道具与角色均采用高精度抠图透明位图，彻底禁用廉价系统表情符号充当图标。
4. **透明素材幕布抠图与三底质检标准**：
   - **食物含绿叶（葱花、香菜、青柠、蒜苗）或绿色道具** → 强制使用 **品红幕 `#FF00FF`** 生图后本地色度+边缘羽化消溢色抠图；
   - **暖红/棕黑炉具、器皿、暖肤色人物胸像（无绿色服饰）** → 强制使用 **绿幕 `#00B140`** 生图后抠图。
   - 抠图后必须在本地合成**深色底、浅米白底、主题底色**三联检查图并用看图工具逐张放大核验：**零绿边/品红边、零邻格残影、缩至卡面实际显示像素（如 64px 宽）依然轮廓锐利一眼可辨**，达标后方可转存。
5. **兴趣卡落地页标准单页五态经营闭环**：
   - 单页面 `pages/index/index` 同页状态切换（禁止底部多页签栏）：
     1. **摊位门面首页**：3:4 手绘摊位门面主图（预留空白牌匾由代码叠字）+ `from=card` 战绩承接横幅 + 段位/累计营业额/最佳纪录/称号数单行直铺 + 醒目主按钮 +「设备升级 / 配方图鉴 / 食客图鉴 / 称号墙」四大入口（不层层套圆角卡片）。
     2. **多波营业关卡**：顶部波次/金币/连击爆燃（Fever）槽 + 中部 1–2 位特色食客动态点单气泡与耐心条 + 下部 4–6 工位并行微操舞台 + 底部备料调味出餐业务栏（连续 5 次完美出餐触发 8 秒爆燃双倍收益）。
     3. **单局营业结算**：营业额、完美率、当局称号横幅、新解锁图鉴提示、「再开一摊 / 回到摊位」。
     4. **三级设备升级**：3 项核心摊位设备（Lv0–Lv3），分别提升食客耐心、工位数/效率、完美小费倍率。
     5. **双图鉴与称号墙**：食材/配方图鉴（含由兴趣卡跳转专属解锁的隐藏招牌款）、5 位特色食客故事图鉴、6 大反差称号收集墙。

---

## 五、每个窗口统一的 9 步标准施工 SOP（怎么做）

每个窗口启动后，严格按以下 9 步推进，一步一验，不跳步：

1. **Step 1 · CLI 版本只读核验**：执行 `interest-card-cli upgrade --check --json` 确认 CLI 为最新（当前已升级至 `0.1.23`）。如遇 `CARD_AUTH_EXPIRED` 按技能规范输出授权链接请创作者确认。
2. **Step 2 · 空白建卡、独立拉取与命名配置**：
   - 执行 `interest-card-cli create --blank --caller-agent=antigravity --json` 拿到全新 `<projectId>`；
   - 执行 `interest-card-cli pull <projectId> /Users/quanxingxiao/workspace/douyin-cards/<对应目录名> --caller-agent=antigravity --json`；
   - 进入该工程根目录，立即阅读工程内随装的 `.agents/skills/douyin-interest-card-generate/SKILL.md`、`references/common/post-card-differences.md`、`douyin-interest-card-design/SKILL.md`、`douyin-interest-card-capability/SKILL.md` 与 `douyin-interest-card-optimize/SKILL.md`；
   - 立即执行 `interest-card-cli rename --name "<作品名称>" --json`；
   - 配置 `config/card-routing.json` 为个人页作品形态及纯客户端无服务端模式；同步更新 `feed/feed-card.json` 的 `PlanName`、`RecommendReasonPrefix`、`RecommendReasonSuffix`、`Button`、合规曲库 `BgMusicUrl` 与 `BgmConfig`，先行 `push` 一次打通沙箱。
3. **Step 3 · 编写工程内 `DESIGN.md`**：将本目录下对应规格说明书的视觉方向、素材清单、主题色值、两档布局与数据契约完整落盘为工程根目录的 `DESIGN.md`。
4. **Step 4 · 批量合图生图、幕布精抠、实寸质检与 7 秒限速转存**：
   - 在工程 `.tmp/` 下生成 `16:9` 宿主背景图，执行 `interest-card-cli asset card-background .tmp/hero.png --json` 获取 `CardBackgroundUrl` 与 `PrimaryColor` 回填 `feed/feed-card.json`；
   - 生成方形项目图标、主舞台底图、3:4 落地页门面主图，以及各四宫格/五联排透明幕布合图；
   - 编写 Python Pillow 脚本在 `.tmp/` 完成精准切格、色度+溢色抑制抠图，生成三底质检拼图并用 `read_file` 逐张放大检查；
   - 严格按 **间隔 `>= 7.0 秒` 串行** 调用 `interest-card-cli transfer-file .tmp/<slice>.png --json`，将返回的平台 HTTPS 地址写入双端 `assets/manifest.ts`，完成后清理 `.tmp/` 临时大图。
5. **Step 5 · 实现兴趣卡（10 秒高爽感核心挑战）**：实现初始呼吸钩子态、10 秒高频点击微操与粒子/动效反馈、翻车/高光双极结算态、小档 `343×300` 与中档 `370×442` 高度自适应布局、本地最高分存档及唯一带参跳转入口。
6. **Step 6 · 实现兴趣卡落地页（完整摊位经营闭环）**：实现门面首屏与 `from=card` 战绩承接横幅、多波食客点单并行微操与 Fever 爆燃、三级摊位升级、食材与食客双图鉴、称号墙与本地持久化存档。
7. **Step 7 · 推送同步、静态+全量校验与沙箱浏览器多态截图看图**：
   - 执行 `interest-card-cli push --message "<改动摘要>" --caller-agent=antigravity --json` → `interest-card-cli status --json` → `interest-card-cli verify --full --json`（报错必改至全绿）；
   - 使用 `interest-card-cli browser` 依次截取并实际用 `read_file` 打开检查：① 整张兴趣卡含宿主壳（`375×812`）、② 纯卡面初始态、③ 卡面操作中与结算态、④ 兴趣卡落地页首屏（含 `from=card` 战绩承接态）与营业关卡态；
   - 执行 `interest-card-cli browser read console --level error` 确认零运行时错误，完毕后 `interest-card-cli browser close`。
8. **Step 8 · 独立子代理 7 维审美盲审（全项 ≥ 4 分门槛）**：
   - 启动只读审美评审子代理，仅传入截图路径、`DESIGN.md` 视觉方向与本规格需求，按「主视觉 / 主题氛围 / 背景利用 / 层次与质感 / 文字处理 / 交互反馈 / 记忆点」7 项打分；任一项 `< 4 分` 立即精修重截，直至全项 `≥ 4 分`。
9. **Step 9 · 1080×1920 竖版封面过审保存、四项基础资料补齐与发布预检交付**：
   - 执行 `interest-card-cli capability share-link --json` 回填 `feed/feed-card.json` 的 `PageURL` 并 `push`；
   - 按三级封面管线（`cover inspect` → `cover anchor` → 本地生图 + `outpaint-guide` → `cover inspect-candidate` 实际看 `_grid.png` 红虚线安全区 → `cover save`）完成过审封面保存；
   - 执行 `interest-card-cli publish config` 保存并回读确认 **名称、简介、方形图标、搜索别名与搜索标签** 四项全部非空非占位；
   - 执行 `interest-card-cli precheck --json` 拿到全绿预检凭证，最后执行 `interest-card-cli open --print-only --json`，向创作者交付项目链接、关键截图与 7 维审美评分表（如需直接提审，再按创作者指令执行 `publish submit --json`）。
