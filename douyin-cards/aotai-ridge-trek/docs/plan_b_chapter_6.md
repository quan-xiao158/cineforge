# 穿越鳌太线 · 方案 B 第六章全量详细实施计划

> **范围**：第六章（D6：拔仙台终极陡雪脊 `3689m` → 3771.2m 测绘顶标方碑 → 拔仙台古庙平顶台地 → 峰顶 360° 自由环视封顶仪式 → 配装流派徽章与全六章科考影像相册）。
> **定位**：全线收官的**「终极强风冲顶 × 自由环视日照金山 × 复盘留存闭环」**高光章，根治旧版踏入峰顶半径即瞬切结算页的生硬中断问题，并打通本地持久化全六章科考相册。
> **当前状态**：仅落盘施工级计划文档，**尚未修改第六章业务源码、未新增第六章 Blender 资产、未改动 `scripts/` 或 `server/scripts/` 受保护脚本**。
> **关联工程**：[aotai-ridge-trek](file:///Users/quanxingxiao/workspace/cineforge/douyin-cards/aotai-ridge-trek/)（项目 ID：`card_7723635446420622120_ext`）
> **前置基准**：共享 `ELEVATION_BASE_M = 2800`、`ELEVATION_SCALE = 38`、`CH1_OFFSET_Z = -150`、第五章已拆分的 `baxian_summit (-532 .. -594)`、物理高原蓝天与透明云层环幕、4K 秦岭雪峰环幕及 WebGL1 `7 sampler2D` 地形着色器。

---

## 一、章节定位、素材复用清单与终章叙事弧线

### 1.1 复用已定稿视觉素材清单（零新增图片流量）

终章全部图片资产与古庙主体均已存在仓库清单中，仅增量新增 2 组顶峰仪式细节模型：

| 资产键 / 文件 | 规格与来源 | 第六章用途 | 状态 |
| :--- | :--- | :--- | :--- |
| `panoCh6Baxian` | `16:9` 拔仙台高清实景档案图 | 测绘顶标方碑、封顶仪式事件与相册 `album_ch6_baxian` 1:1 展示 | 复用已有 |
| `panoCh5Dayehai` | `16:9` 大爷海高清实景档案图 | 冲顶前晨光 `dayehai_sunrise` 事件与相册展示 | 复用已有 |
| 全 6 张章节 `panoCh*` | 既有清单 `16:9` 实景档案图 | 汇总为「秦岭科考影像相册」（6/6 全图鉴明信片） | 复用已有 |
| `Landmark_BaxianTemple` | 已在 `aotai_landmarks.glb` | 拔仙台 `3771.2m` 古庙残垣主体建筑（零重复建模） | 复用已有 |
| `glbLandmarks`（待增量导出） | 未压缩 `.glb`（目标 `< 1.15 MB`） | 新增 `Landmark_Baxian_TrigStele`、`Prop_Summit_PrayerCairn` | 施工时更新 |

### 1.2 叙事与关卡体验弧线（D6：最后雪脊 → 终极横风 → 自由环视封顶 → 荣耀复盘）

第六章主脊极短却最具仪式张力（`z: -532 → -546`，全长 `14m` 高寒陡雪脊，高程抬升 `+82.2m`）：

1. **仰望拔仙台黎明金光（`z = -533`, `3695m`, `D6 06:45`）**：开局视野直指 `z = -546` 处的古庙残垣剪影，配合 `06:45` 破晓金色斜光，氛围感拉满。
2. **终极 10 级顶峰横风检核（`z: -535 .. -543`）**：触发 `ch6_final_ridge_wind` 综合考核双杖防推、冰爪抓地与羽绒锁温；晴空时无缝衔接 `dayehai_sunrise` 晨光时刻。
3. **3771.2m 测绘顶标方碑 & 东侧观海玛尼石（`z = -544.5 .. -546`）**：靠近方碑可检视秦岭最高峰海拔碑记；东侧观海边缘立着大型祈福玛尼石引导玩家转头俯瞰大爷海冰斗湖。
4. **峰顶 360° 自由环视封顶仪式（根治秒切屏）**：抵近 `BAXIAN_TEMPLE_POS` 不再立刻跳走结算页！先弹出 `ch6_baxian_summit_ceremony` 庆祝弹窗，玩家选**「留驻峰顶自由环视 360°」**即可在无失温扣血、通透金光环境下任意拖动视角俯瞰秦岭云海与大爷海，随时点击右下角金色胶囊 **`完成 3771.2m 封顶结算`** 进入结业复盘。
5. **S 级结业复盘与重玩留存闭环**：结算页呈现 S/A/B/C 评级、5 选 1 **配装流派复盘徽章**、6 项生理行程数据与 **全六章「秦岭科考影像相册」本地持久化进度**。

### 1.3 抖音兴趣卡 / 个人页作品合规口径

- 终章结业页显著保留 `RESERVE_COMPLIANCE_NOTICE`（“现实中鳌太线属太白山国家级自然保护区核心区，严禁非法穿越。本作品仅作冰川地貌科考与防失温安全演练”）；
- 鼓励用户将主动安全下撤与严谨配装同样视为高水准表现，严禁出现“征服无人区 / 挑衅自然 / 冒险打卡”等导向文案。

---

## 二、空间拓扑、峰顶安全驻留态与防生硬切屏契约（`src/game/aotai-map.ts` & `trek-engine.ts`）

### 2.1 第六章精确坐标表（`ELEVATION_BASE_M = 2800`, `ELEVATION_SCALE = 38`）

| 坐标位置 | 关键点 / 地标 | 目标海拔 | 世界 Y (`(e-2800)/38`) | 弦坡角度（说明） | 可走半宽 `halfWidth` | 地形平整垫 / 交互触发 |
| :--- | :--- | ---: | ---: | ---: | ---: | :--- |
| `z = -532` | 第六章入口（`cx = +0.69`，衔接第五章） | `3689m` | `+23.39m` | — | `7.4m` | 切入 `baxian_summit`（`snowBase = 0.62`） |
| `z = -533` | **第六章直达出生点**（`cx = +1.24`） | `~3695m` | `+23.55m` | `+8.8°` | `7.5m` | 预设 `yaw` 直对拔仙台古庙，`pitch = +0.16` |
| `z = -540` | 冲顶最后陡雪脊（`cx = +5.12`） | `~3742m` | `+24.79m` | `+8.8°`（`+14.8°` 冲顶陡感） | `7.9m` | 终极横风 `ch6_final_ridge_wind` 主区 |
| `z = -544.5, x = +5.82` | 3771.2m 测绘顶标方碑（`BAXIAN_STELE_POS`） | `~3770m` | `+25.53m` | `+2.8°` | `8.3m` | 距主脊中轴 `cx=7.60` 偏西 `-1.78m`；检视 `<= 6.2m` |
| `z = -546, x = +8.42` | 拔仙台古庙顶峰台地（`BAXIAN_TEMPLE_POS`） | `3771.2m` | `+25.56m` | `0.0°` | `8.4m` | 现有 `FLAT_PADS` (`innerR: 4.8, outerR: 11`) |

### 2.2 根治现有生硬切屏缺陷（`src/game/trek-engine.ts:1532`）

**现存缺陷**：原 `stepTrek3D` 在距 `BAXIAN_TEMPLE_POS <= 5.2m` 或 `z <= -549.5` 时直接写入 `state.phase = 'summary'`，导致玩家连古庙和 360° 峰顶全景都没看清就被强行切出画面。

**修复契约（新增状态字段 + 显式结算函数）**：
1. 在 `TrekState` 新增 `summitReached: boolean`（默认 `false`）；
2. 首次满足 `Math.hypot(pos.x - BAXIAN_TEMPLE_POS.x, pos.z - BAXIAN_TEMPLE_POS.z) <= 6.2 || pos.z <= -549.5` 且 `!state.summitReached` 时：
   - 置 `state.summitReached = true`、`state.maxElevationM = Math.max(state.maxElevationM, 3771.2)`；
   - 将 `6` 写入 `state.completedChapters`，将 `'album_ch6_baxian'` 写入 `state.unlockedAlbumIds`；
   - 弹出 `ch6_baxian_summit_ceremony`（不改 `phase`！）；
3. 当 `state.summitReached === true` 留驻峰顶期间：
   - **安全保护**：跳过低温扣血、体力/水分消耗与时钟推进，让玩家毫无焦虑地自由走动与 360° 环视日照金山和大爷海；
4. 新增导出纯函数 **`completeSummitSummary(state: TrekState)`**：
   - 仅当玩家点击仪式弹窗的「立即完成封顶结算」或徒步态右下角金色胶囊 `完成 3771.2m 封顶结算` 时调用；
   - 设置 `state.phase = 'summary'`、`state.outcome = 'summit_master'`、`state.activeEvent = null` 并记录登顶日志。

### 2.3 既有事件避重与新增交互常量

- **避重收窄**：将 `src/game/aotai-data.ts` 中既有 `dayehai_sunrise` 增加 `minZ: -543, maxZ: -535`，避免与第五章 `ch5_dayehai_cirque_survey` 或峰顶封顶仪式冲突。
- **新增常量**：`export const BAXIAN_STELE_POS: Vec3 = makePos(5.82, -544.5)`；`resolveTrekCollision` 中 `nearbyInteractableId` 扩展至 **11 处**，新增 `baxian_summit_stele`（距方碑 `<= 6.2m`）。

---

## 三、3D 美术、Blender 5.2.1 终章细节模型与登顶金光氛围

### 3.1 WebGL1 硬约束与容量预算

- **地形着色器**：严格保持 **7 个 `sampler2D`** 不变；
- **接触阴影池**：沿用第五章 `MAX_CONTACT_SHADOWS = 1152`（本章仅新增 2 处，总裕度充足）；
- **GLB 总体积预算**：`aotai_landmarks.glb` 终极封顶严格 **`< 1.15 MB`**（无压缩 `.glb`）。

### 3.2 第六章新增 Blender 5.2.1 模型明细（`build_aotai_assets.py`）

| 模型名 | 预算面数 | 包围盒目标（Blender XYZ） | 结构部件与材质绑定 |
| :--- | :---: | :---: | :--- |
| `Landmark_Baxian_TrigStele` | `240 tris` | `1.2 × 1.2 × 2.2m` | 四棱花岗岩海拔测绘方碑（`Mat_GraniteRuin`）+ 镀锌三角测绘觇标（`Mat_RustedSteel`）+ 顶标橙片（`Mat_BeaconOrange`） |
| `Prop_Summit_PrayerCairn` | `220 tris` | `1.6 × 1.6 × 1.5m` | 峰顶大型花岗岩玛尼叠石（`Mat_GraniteRuin`）+ 迎风标旗杆（`Mat_RustedSteel` + `Mat_BeaconOrange`） |

### 3.3 摆放坐标与登顶日照金山通透光效（`src/lib/aotai-three.ts`）

| 实例 | 摆放坐标 | 旋转 / 说明 | 接触阴影尺寸 |
| :--- | :--- | :--- | :--- |
| `Landmark_Baxian_TrigStele` | `BAXIAN_STELE_POS`（`x = 5.82, z = -544.5`） | `ry = 0.25`（位于古庙西南前坪） | `1.6 × 1.6m` |
| `Prop_Summit_PrayerCairn` | 峰顶东侧观海边缘 `cx + 3.6, z = -545.5` | `ry = -0.8`（引导视线俯瞰东侧大爷海） | `2.0 × 2.0m` |

- **登顶通透金光氛围**：当 `state.summitReached === true && state.weather === 'clear'` 时，在渲染循环平滑将 `fogDensityWorld *= 0.72` 并微幅偏暖逆光色温（`+0.04` 暖琥珀插值），使 360° 四向雪峰环幕与下方蓝宝石大爷海纤毫毕现，成为全场最难忘的一帧截图。

---

## 四、终章机制、配装流派复盘引擎与全六章影像相册契约

### 4.1 第六章直达初始化（`src/game/trek-engine.ts`）

- 扩展参数签名：`createTrekSession(loadout, starterBonus?, startChapter: 1 | 2 | 3 | 4 | 5 | 6 = 1)`
- 当 `startChapter === 6` 时：
  - `pos`: `z = -533`, `x = sampleRidgeCenterX(-533)`（`+1.24`），`yaw` 正对拔仙台古庙，`pitch = +0.16`；
  - `day = 6`, `hourOfDay = 6.75`（`06:45` 峰顶日出破晓窗口）；
  - `weather = 'clear'`, `elevationM = 3695`, `coreTempC = 36.3`, `innerMoisturePct = 18`, `stamina = 76`, `hydration = 72`, `visibility = 94`；
  - **防误弹预置**：`triggeredEventIds` 预填第 1–5 章全部一次性事件 ID，`completedChapters: [1, 2, 3, 4, 5]`；
  - 初始日志：`D6 06:45 晨光破晓！前方 14 米陡雪脊尽头即是秦岭主峰拔仙台 3771.2m，稳住最后一口气！`

### 4.2 配装流派复盘徽章 `evaluateExpeditionBadge(state)`（纯函数契约）

在 `src/game/aotai-data.ts` 新增 `ExpeditionBadge` 接口与纯函数 `evaluateExpeditionBadge(state)`，按以下优先级唯一判定 1 枚徽章：

| 优先级 | `id` | 徽章名称 | 判定条件 | 结算短评 |
| :---: | :--- | :--- | :--- | :--- |
| 1 | `rational_guardian` | **理性避险派** | `state.outcome === 'wise_retreat'` | 读懂山风预警及时转身，安全归家即满分智慧 |
| 2 | `alpine_scientist` | **全图科考家** | `state.unlockedAlbumIds.length >= 5` 或 `state.inspectedInteractables.length >= 6` | 完整归档秦岭垂直带地貌与水文科考影像 |
| 3 | `ultralight_runner` | **轻量快穿派** | `state.outcome === 'summit_master' && state.totalWeightKg < 14.0` | 极简背负控制优异，高海拔体能分配游刃有余 |
| 4 | `fortress_survivor` | **重装堡垒派** | `state.coldProtectionC >= 20 && state.minCoreTempC >= 35.9` | 防风保暖体系完备，全程核心体温稳如磐石 |
| 5 | `iron_will_hiker` | **稳健穿越者** | 兜底默认 | 遵循科学配速与扎营节奏完成本次演练 |

### 4.3 全六章「秦岭科考影像相册」数据契约与本地持久化（`aotai_album_v1`）

新建 `AOTAI_ALBUM_CARDS`（`src/game/aotai-data.ts`）并配合轻量存储工具读写 `Taro.getStorageSync / setStorageSync('aotai_album_v1')`（所有存储调用包 `try/catch` 容错防小程序隐私/配额异常）：

| 相册 ID | 章节 | 标题 | 绑定资产键 | 解锁条件 |
| :--- | :---: | :--- | :--- | :--- |
| `album_ch1_tangkou` | D1 | 塘口禁穿界碑与盆景园云海 | `panoCh1Bonsai` | 检视 2560m 牌或完成第一章 |
| `album_ch2_maijie` | D2 | 鳌山导航架与刀劈梁刃脊 | `panoCh2Nav` | 完成第二章（`chapterMilestone: 2` 同步补写 `unlockAlbumId`） |
| `album_ch3_shuowozi` | D3 | 水窝子落叶松避风谷底 | `panoCh3Camp2800` | 完成第三章或在白云峡安全下撤 |
| `album_ch4_stonesea` | D4 | 九重石海第四纪花岗岩海 | `panoCh4StoneSea` | 完成第四章或检视石海避风环 |
| `album_ch5_dayehai` | D5 | 大爷海冰斗湖 3590m | `panoCh5Dayehai` | 完成 `ch5_dayehai_cirque_survey` 或观测牌 |
| `album_ch6_baxian` | D6 | 拔仙台古庙顶峰 3771.2m | `panoCh6Baxian` | 登顶触发 `summitReached` |

```ts
export interface PersistedAlbumStore {
  version: 1
  unlockedIds: string[]
  bestElevationM: number
  lowestSafeTempC: number
  summitCount: number
  retreatCount: number
  lastUpdatedAt: string
}
```

### 4.4 第六章可交互地标与事件数值表（`src/game/aotai-data.ts`）

| ID | 类型 / 触发条件 | 选项（标签 / 装备需求） | 精确数值联动 |
| :--- | :--- | :--- | :--- |
| `baxian_summit_stele` | 可交互（距方碑 `<= 6.2m`）<br>配图：`panoCh6Baxian` | ① 核对 3771.2m 海拔坐标并留影<br>② 默念保护区公约致敬秦岭 | ① `unlockAlbumId: 'album_ch6_baxian'`, `animKind: 'gps'`<br>② `stamina +5` |
| `ch6_final_ridge_wind` | 主线（`baxian_summit`, `minZ: -543`, `maxZ: -535`, `prio: 94`）<br>配图：`panoCh6Baxian` | ① 冰爪+双杖低姿顶住最后十米横风（需 `poles`）<br>② 紧拉羽绒风帽稳步贴轴挪进（需 `down`）<br>③ 咬牙无缓冲硬顶强风冲刺 | ① `stamina -5`, `animKind: 'poles'`<br>② `wearDown: true`, `coreTemp +0.2`, `stamina -8`<br>③ `stamina -16`, `coreTemp -0.6` |
| `ch6_baxian_summit_ceremony` | 峰顶仪式（`summitReached` 首次触发, `prio: 100`）<br>配图：`panoCh6Baxian` | ① 留驻峰顶自由环视 360° 日照金山（推荐）<br>② 立即完成 3771.2m S 级封顶结算 | ① 关闭弹窗保留 `summitReached = true`，冻结扣血/时间，显露右下金色结算胶囊<br>② 直接调用 `completeSummitSummary(state)` 结算 `summit_master` |

---

## 五、UI / 3×2 全六章整备矩阵 / 相册弹窗与结算页升级

### 5.1 整备页 3×2 全六章矩阵与相册入口（`src/pages/index/index.tsx`）

- 将 6 章直达胶囊完整点亮为对称 **3×2 网格**：
  - 第 1 行：`1·塘口 1800m` | `2·麦秸岭 3250m` | `3·水窝子 3100m`
  - 第 2 行：`4·石海 3260m` | `5·万仙阵 3545m` | `6·拔仙台 3695m`
- 整备页右上角新增轻量化胶囊入口 **`科考相册 (X/6)`**，打开 `16:9` 实景卡片图鉴弹窗（未解锁显示磨砂暗影与章节获取提示，已解锁可点击放大欣赏并查看历史最高海拔/通关次数）。

### 5.2 徒步态峰顶驻留态 HUD 与结算页升级

- **峰顶自由环视态**（`hud.summitReached === true`）：
  - 顶部状态栏显示柔和暖金徽标：`已登顶拔仙台 3771.2m · 自由环视模式`；
  - 右下角浮现金色主按钮：**`完成 3771.2m 封顶结算`**（点击触发 `completeSummitSummary`）。
- **S/A/B/C 结算页强化**：
  - 顶部评级卡片旁展示 **`evaluateExpeditionBadge` 流派徽章卡**（徽章名 + 一句克制短评）；
  - 保留 6 项核心指标（最高海拔 / 最低核心体温 / 最高内层湿度 / 累计里程 / 宿营夜数 / 最终背负）；
  - 底部新增**本次解锁科考剧照横条**与 `查看全六章相册 (X/6)` 按钮。

### 5.3 `DESIGN.md` 同步

- 记录第六章峰顶安全驻留态、3×2 全六章直达矩阵、流派徽章与本地持久化科考相册结构，严守零原始 CDN URL。

---

## 六、分步实施顺序与全线闭环验收清单

### 6.1 改动文件清单与 5 个原子步骤

1. **步骤 1 · 顶标坐标与交互扩展**：修改 `src/game/aotai-map.ts`（新增 `BAXIAN_STELE_POS`、扩展 `nearbyInteractableId` 至 11 处）。
2. **步骤 2 · Blender 5.2.1 建模与上传**：编辑 `build_aotai_assets.py` 新增 `Landmark_Baxian_TrigStele`、`Prop_Summit_PrayerCairn` → 导出未压缩 `aotai_landmarks.glb`（核验 `< 1.15 MB`）→ 目视预览 → 串行 `transfer-file` 上传并更新 `src/assets/manifest.ts`。
3. **步骤 3 · 3D 摆放与登顶通透金光**：修改 `src/lib/aotai-three.ts`（摆放测绘方碑与观海玛尼石及接触阴影；`summitReached && clear` 时平滑降雾并微润暖金光效）。
4. **步骤 4 · 峰顶驻留态、流派徽章与相册持久化**：修改 `src/game/aotai-data.ts` 与 `src/game/trek-engine.ts`（新增 `summitReached`、`completeSummitSummary`、`evaluateExpeditionBadge`、`AOTAI_ALBUM_CARDS`、收窄 `dayehai_sunrise` Z 区间、新增第六章事件与 `startChapter: 1..6`）。
5. **步骤 5 · 3×2 全六章 UI、相册弹窗与结算页**：修改 `src/pages/index/index.tsx`、`DESIGN.md`，清理 `.tmp/`。

### 6.2 验收命令与沙箱浏览器全六章闭环检查项

```bash
cd /Users/quanxingxiao/workspace/cineforge/douyin-cards/aotai-ridge-trek
interest-card-cli upgrade --check --json
interest-card-cli transfer-file .tmp/aotai_landmarks.glb --json
interest-card-cli push --message "第六章全量实现：拔仙台自由环视封顶、流派徽章与全六章科考相册" --caller-agent=antigravity --json
interest-card-cli verify --full --json
interest-card-cli preview --json
```

**沙箱浏览器全线闭环验收清单（Console 0 Error）**：
- [ ] **整备页 3×2 六章矩阵 & 相册入口**：390px 窄屏 6 枚章节按钮对称无截断，`科考相册 (X/6)` 正常弹窗显示解锁/未解锁态。
- [ ] **第 6 章直达开局（`z = -533`, `D6 06:45`）**：无误弹第 1–5 章事件，抬头直望金色破晓下的拔仙台古庙剪影。
- [ ] **峰顶自由环视不秒切屏**：抵达古庙触发 `ch6_baxian_summit_ceremony`，选择留驻后可自由 360° 拖动环视雪峰与大爷海且体温/时钟安全冻结。
- [ ] **主动封顶结算与流派徽章**：点击右下金色 `完成 3771.2m 封顶结算` 正确进入 S 级结业页，展示对应流派徽章与 `RESERVE_COMPLIANCE_NOTICE` 合规说明。
- [ ] **科考相册本地持久化**：刷新/重进页面后，`aotai_album_v1` 已解锁剧照与历史最高海拔 `3771.2m` 完整保留无报错。
