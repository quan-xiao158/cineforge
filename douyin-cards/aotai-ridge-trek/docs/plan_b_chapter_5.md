# 穿越鳌太线 · 方案 B 第五章全量详细实施计划

> **范围**：第五章（D5：万仙阵前缘 `3540m` → 万仙阵极寒风口 `3655m` → 大爷海冰斗湖观景支岔 `3625m` 科考石屋 → 冲顶雪脊前缘 `3689m`）。
> **定位**：全线首次跨入 `3600m+` 稀薄空气层的**「高原低氧呼吸耗能 × 冰斗湖水文科考」**枢纽章，承接第四章九重石海并直接拉起终章拔仙台 `3771.2m` 冲顶势能。
> **当前状态**：仅落盘施工级计划文档，**尚未修改第五章业务源码、未新增第五章 Blender 资产、未改动 `scripts/` 或 `server/scripts/` 受保护脚本**。
> **关联工程**：[aotai-ridge-trek](file:///Users/quanxingxiao/workspace/cineforge/douyin-cards/aotai-ridge-trek/)（项目 ID：`card_7723635446420622120_ext`）
> **前置基准**：共享 `ELEVATION_BASE_M = 2800`、`ELEVATION_SCALE = 38`、`CH1_OFFSET_Z = -150`、物理高原蓝天与透明云层环幕、4K 秦岭雪峰环幕及 WebGL1 `7 sampler2D` 地形着色器。

---

## 一、章节定位、素材复用清单与叙事体验弧线

### 1.1 复用已定稿视觉素材清单（零新增图片流量）

本章全面复用既有高海拔冰川湖泊实时着色器与已上传高清实景图，仅增量导出新版 `aotai_landmarks.glb`：

| 资产键 / 文件 | 规格与来源 | 第五章用途 | 状态 |
| :--- | :--- | :--- | :--- |
| `panoCh5Dayehai` | `16:9` 大爷海高清实景档案图 | 冰斗湖观景木牌、大爷海水文科考事件与相册 `album_ch5_dayehai` 1:1 展示 | 复用已有 |
| `panoCh4StoneSea` | `16:9` 高清实景档案图 | 万仙阵风口石塔地标与高海拔低氧预警事件弹窗 1:1 展示 | 复用已有 |
| `texGraniteDiff` / `Norm` | `512–1024` POT 无缝贴图 | 绑定万仙阵石塔与干砌科考石屋墙体 | 复用已有 |
| `texSnowDiff` / `Norm` | `512–1024` POT 无缝贴图 | 支撑 `snowBase = 0.52` 万仙阵极寒雪坡地表层次 | 复用已有 |
| `texWeatheredWoodDiff` / `Norm` | `1024×1024` POT 无缝贴图 | 绑定石屋避风浅门廊与大爷海水文观测木牌 | 复用已有 |
| `lakeMat`（`DAYEHAI_SPEC`） | `1 Draw Call` 纯数学菲涅尔冰蓝着色器 | 零新增采样器渲染 `3590m` 大爷海冰斗湖实时水波与冰缘霜环 | 复用已有 |
| `glbLandmarks`（待增量导出） | 未压缩 `.glb`（目标 `< 1.05 MB`） | 新增 `Landmark_Wanxian_Monolith`、`Landmark_Dayehai_StoneHut`、`Prop_Dayehai_SurveyBoard` | 施工时更新 |

### 1.2 叙事与关卡体验弧线（D5：万仙阵低氧 → 大爷海冰斗湖 → 仰望主峰）

第五章主脊紧凑陡峻（`z: -505 → -532`，全长 `27m`），并于东侧新增 `22.94m` 冰斗湖观景支岔 `dayehai_overlook`，节奏呈“高压喘息 → 豁然惊艳 → 冲顶蓄势”：

1. **踏入万仙阵冰川石塔风口（`z: -505 → -526`, `3540m → 3655m`）**：植被彻底归零，积雪覆盖率跃升至 `snowBase = 0.52`，花岗岩风口石塔阵列（`Landmark_Wanxian_Monolith`）在黎明金光中指引中轴线；靠近弹出 `检视 · 万仙阵风口石塔`。
2. **3600m+ 高原低氧呼吸耗能教学（`ch5_wanxian_altitude`）**：跨过 `3500m` 稀薄空气过渡带后激活 `altitudeFatigueMult`——强行 `3x` 冲刺体能消耗额外放大 `+55%`、水分消耗 `+22%`，引导玩家切回 `1x` 匀步并及时饮用热姜水或沸雪补能。
3. **右转东侧支岔登临大爷海冰斗湖观景台（`z = -530`, 向 `+X` 延伸 `22.94m`）**：抵达 `3625m` 干砌科考石屋（`Landmark_Dayehai_StoneHut`）与观景石台（`DAYEHAI_OVERLOOK_POS`），近距离俯瞰下方 `3590m` 蓝宝石湖面与冰缘霜环；同时激活 **`filter` 便携净水滤芯直饮**（距湖心 `21.95m <= 29.0m`）、**`dayehai_camp` 极寒宿营**及 **`ch5_dayehai_cirque_survey` 冰斗湖水文科考**（解锁 `album_ch5_dayehai`）。
4. **重返主脊冲刺段前缘（`z = -532`, `3689m`）**：回到主脊北望拔仙台终章陡雪脊，触发 `ch5_wanxian_complete`（`chapterMilestone: 5`），完成终极整备交接。

### 1.3 抖音兴趣卡 / 个人页作品合规口径

- 严格限定为“太白山国家级自然保护区核心区严禁非法穿越 · 高海拔低氧生理科考与冰斗湖地貌观测演练”；
- 严禁渲染肺水肿/脑水肿/失温昏厥等惊悚症状描写，高原低氧统一表达为“空气稀薄导致呼吸加深与体能消耗加快，建议放缓配速或宿营适应”。

---

## 二、空间拓扑、`AOTAI_ZONES` 区间拆分与冰斗湖支岔契约（`src/game/aotai-map.ts`）

### 2.1 第五章主脊与冰斗湖支岔精确坐标表（`ELEVATION_BASE_M = 2800`, `ELEVATION_SCALE = 38`）

| 坐标位置 | 关键点 / 地标 | 目标海拔 | 世界 Y (`(e-2800)/38`) | 弦坡角度（说明） | 可走半宽 `halfWidth` | 地形平整垫 / 交互触发 |
| :--- | :--- | ---: | ---: | ---: | ---: | :--- |
| `z = -505` | 第五章入口（`cx = -11.37`，衔接第四章） | `3540m` | `+19.47m` | — | `8.6m` | 积雪基底跃升，零植被裸岩雪脊 |
| `z = -506` | **第五章直达出生点**（`cx = -11.07`） | `~3545m` | `+19.61m` | `+8.2°` | `8.5m` | 预设 `yaw` 正对 `z = -526` 万仙阵风口 |
| `z = -526` | 万仙阵风口石塔（`WANXIAN_PASS_POS`, `cx = -2.51`） | `3655m` | `+22.50m` | `+8.2°`（`+12.0°` 体感爬升） | `6.8m` | 石塔风标；检视触发半径 `<= 6.5m` |
| `z = -530` | 大爷海支岔口（`DAYEHAI_FORK_POS`, `cx = -0.39`） | `~3678m` | `+23.11m` | `+8.8°` | 支岔口 | 右侧 `+X` 分出观景支岔，橙旗指引 |
| `x = +21.11, z = -538` | **大爷海观景石台**（`DAYEHAI_OVERLOOK_POS`） | `3625m` | `+21.71m` | `-3.5°` 下探 | `3.8m` 宽 | 距湖心 `(39.49, -550)` 精确 `21.95m`（在 `lakeRimMin=18.5m` 外 `3.45m`、在 `filter` 半径 `29.0m` 内）；营地 `radiusM: 7.5` |
| `z = -532` | 第五章终点（`cx = +0.69`，衔接第六章冲顶） | `~3689m` | `+23.39m` | `+8.8°` | `7.4m` | `maxZ <= -530` 触发 `ch5_wanxian_complete` |

### 2.2 `AOTAI_ZONES` 关键架构拆分（补齐 `chapterIndex: 5`）

当前源码 `src/game/aotai-map.ts` 缺少 `chapterIndex: 5` 独立子区，须将原 `baxian_summit`（`-505 .. -594`）拆分为以下两段，并在 `AotaiZoneDef['id']` 联合类型中新增 `'wanxian_array'`：

| `id` | `index` | `chapterIndex` | Z 区间 | 海拔区间 | `crosswindFactor` | `shelterFactor` | `screeFactor` | `treeFactor` | `snowBase` |
| :--- | :---: | :---: | :---: | :---: | ---: | ---: | ---: | ---: | ---: |
| **`wanxian_array`** *(新增)* | `8` | **`5`** | `-505 .. -532` | `3540–3689m` | `0.84` | `0.20` | `0.85` | `0.00` | **`0.52`** |
| `baxian_summit` *(收窄)* | `9` | `6` | `-532 .. -594` | `3689–3771.2m` | `0.90` | `0.16` | `0.90` | `0.00` | `0.62` |

> 同步核查 `src/game/trek-engine.ts` 中 `pickNextWeather` 的 `zone.id` 分支，补充 `zone.id === 'wanxian_array'`（建议权重：`blizzard 0.40 / fog 0.35 / clear 0.25`）。

### 2.3 地形雕刻防穿帮避坑要点与新增导出常量

1. **新增导出常量**（`src/game/aotai-map.ts`）：
   - `export const WANXIAN_PASS_Z = -376 + CH1_OFFSET_Z`（`-526`）
   - `export const WANXIAN_PASS_POS: Vec3 = makePos(sampleRidgeCenterX(WANXIAN_PASS_Z), WANXIAN_PASS_Z)`
   - `export const DAYEHAI_FORK_Z = -380 + CH1_OFFSET_Z`（`-530`）
   - `export const DAYEHAI_FORK_X = sampleRidgeCenterX(DAYEHAI_FORK_Z)`（`-0.39`）
   - `export const DAYEHAI_FORK_POS: Vec3 = makePos(DAYEHAI_FORK_X, DAYEHAI_FORK_Z)`
   - `export const DAYEHAI_OVERLOOK_X = 21.11`
   - `export const DAYEHAI_OVERLOOK_Z = -538`
   - `export const DAYEHAI_OVERLOOK_POS: Vec3 = makePos(DAYEHAI_OVERLOOK_X, DAYEHAI_OVERLOOK_Z)`
2. **新增侧向支岔 `SIDE_BRANCHES`**（长度 `22.94m`，联合类型扩充 `'dayehai_overlook'`）：
   - `id: 'dayehai_overlook'`, `ax: -0.39, az: -530` → `bx: 21.11, bz: -538`, `halfWidth: 3.8`, `elevA: 3678`, `elevB: 3625`。
3. **核心避坑点：防止大爷海冰斗湖碗壁顶穿观景台与石屋**：
   - 在 `sampleTerrainHeight` 中，冰斗湖碗壁雕刻区间为 `dLake < 29.0`（在 `dLake = 20.5` 处将地形强行抬升至 `rimOuterY = DAYEHAI_WATER_Y + 4.8 = 25.59m`），且该段代码位于 `SIDE_BRANCHES` 混合**之后**；
   - 由于 `DAYEHAI_OVERLOOK_POS` 距湖心 `21.95m` 正处于 `20.5 .. 29.0` 过渡环内，**必须**将 `{ x: DAYEHAI_OVERLOOK_X, z: DAYEHAI_OVERLOOK_Z, innerR: 4.0, outerR: 7.5 }` 加入 `FLAT_PADS`，并在 `FLAT_PADS` 压平段显式判断 `dDayehaiOverlook < 7.5` 时将 `targetPadY` 压平至 `elevationToHeightY(3625)`（`+21.71m`，稳稳高出湖面 `+0.92m`），彻底杜绝碗壁穿模遮挡湖景与石屋地基。
4. **营地与交互扩展**：
   - 在 `AOTAI_CAMPS` 新增 `dayehai_camp`（`pos: DAYEHAI_OVERLOOK_POS`, `radiusM: 7.5`, `shelterFactor: 0.78`, `hasWater: true`, `elevationM: 3625`）；
   - `resolveTrekCollision` 中 `nearbyInteractableId` 扩展至 **10 处**，追加：
     - `wanxian_monolith`（距 `WANXIAN_PASS_POS <= 6.5m`）
     - `dayehai_overlook_board`（距 `DAYEHAI_OVERLOOK_POS <= 6.5m`）

---

## 三、3D 美术、Blender 5.2.1 增量建模与冰斗湖观景台布置

### 3.1 WebGL1 硬约束与容量预算

- **地形着色器**：严格保持 **7 个 `sampler2D`** 不变，零新增纹理槽位；
- **接触阴影池**：将 `MAX_CONTACT_SHADOWS` 由 `1120` 安全上调至 **`1152`**（本章新增 7 处接触阴影：石塔 ×1、石屋 ×1、观测木牌 ×1、支岔引导旗杆 ×4）；
- **GLB 总体积预算**：`aotai_landmarks.glb` 控制严格 **`< 1.05 MB`**（未压缩 `.glb`，零 Draco/KTX2 扩展）。

### 3.2 第五章新增 Blender 5.2.1 模型明细（`build_aotai_assets.py`）

输出规范：无压缩 `.glb`、Y-up、底部锚定 `min_z = 0.0`、含 `COLOR_0` 顶点色分层，复用既有材质池。

| 模型名 | 预算面数 | 包围盒目标（Blender XYZ） | 结构部件与材质绑定 |
| :--- | :---: | :---: | :--- |
| `Landmark_Wanxian_Monolith` | `300 tris` | `2.4 × 2.0 × 3.8m` | 叠层冰川花岗岩石塔阵列（`Mat_GraniteRuin`）+ 高寒风标柱（`Mat_RustedSteel`）+ 顶部橙色指引旗片（`Mat_BeaconOrange`） |
| `Landmark_Dayehai_StoneHut` | `420 tris` | `3.8 × 3.2 × 2.3m` | 秦岭干砌花岗岩避风石屋（`Mat_GraniteRuin`）+ 斜坡防雪镀锌铁皮屋顶（`Mat_RustedSteel`）+ 避风浅门廊（`Mat_WeatheredWood`） |
| `Prop_Dayehai_SurveyBoard` | `180 tris` | `1.6 × 0.45 × 2.0m` | 大爷海 `3590m` 冰斗湖水文观测木牌（`Mat_WeatheredWood`）+ 岸缘低矮橙色定位桩（`Mat_BeaconOrange`） |

### 3.3 第五章 3D 摆放坐标、朝向、接触阴影与净空表

| 实例 | 摆放坐标 | 旋转 / 说明 | 接触阴影尺寸 |
| :--- | :--- | :--- | :--- |
| `Landmark_Wanxian_Monolith` | `WANXIAN_PASS_POS` 旁 `cx + 2.4, z = -526` | `ry = -0.25`（风标迎主脊来路） | `2.8 × 2.4m` |
| `Landmark_Dayehai_StoneHut` | `DAYEHAI_OVERLOOK_POS` 偏西北 `(-1.8, -1.6)` | `ry = 0.65`（门廊背风朝观景台内） | `4.2 × 3.6m` |
| `Prop_Dayehai_SurveyBoard` | `DAYEHAI_OVERLOOK_POS` 偏东南 `(+2.1, -1.5)` | `ry = -0.95`（面朝玩家与湖心连线） | `1.8 × 1.1m` |
| `Prop_WindFlag_Post` ×4 | 沿 `dayehai_overlook` 支岔等距排布（`t = 0.2, 0.45, 0.7, 0.9`） | 清晰标示冰斗湖右拐观景路线 | 各 `0.9 × 0.9m` |

> **净空保护（`isNearExcludedArea` in `src/lib/aotai-three.ts`）**：追加 `DAYEHAI_OVERLOOK_POS`（`r = 6.2m`）与 `WANXIAN_PASS_POS`（`r = 4.5m`），避免随机巨石阻塞观景台视线或石屋门口。

---

## 四、核心生存机制落地与全量事件数值表

### 4.1 第五章直达初始化（`src/game/trek-engine.ts`）

- 扩展参数签名：`createTrekSession(loadout, starterBonus?, startChapter: 1 | 2 | 3 | 4 | 5 = 1)`
- 当 `startChapter === 5` 时：
  - `pos`: `z = -506`, `x = sampleRidgeCenterX(-506)`（`-11.07`），`yaw` 正对 `z = -526` 万仙阵风口，`pitch = 0.12`；
  - `day = 5`, `hourOfDay = 6.35`（`06:21` 极寒黎明金光初现，日照金山穿透雪脊）；
  - `weather = 'clear'`, `elevationM = 3545`, `coreTempC = 36.4`, `innerMoisturePct = 20`, `stamina = 80`, `hydration = 74`, `visibility = 92`；
  - **防误弹预置**：`triggeredEventIds` 预填第 1–4 章全部一次性事件 ID，`completedChapters: [1, 2, 3, 4]`；
  - 初始日志：`D5 06:21 踏入 3545m 万仙阵雪脊！海拔逼近 3600m 稀薄空气层，请切回 1x 匀步，右侧支岔可俯瞰大爷海冰斗湖。`

### 4.2 新增物理机制：「3600m+ 高原低氧呼吸耗能乘数（`altitudeFatigueMult`）」

在 `src/game/trek-engine.ts` 的 `stepTrek3D` 体力与水分消耗段增量接入：

```ts
const highAltMask = clamp((state.elevationM - 3500) / 280, 0, 1)
const altitudeFatigueMult =
  1 +
  highAltMask *
    (state.paceMode === 3 ? 0.55 : state.paceMode === 2 ? 0.28 : 0.10)
const altitudeHydrationMult = 1 + highAltMask * 0.22
```

- 将 `drain` 乘以 `altitudeFatigueMult`，将水分消耗乘以 `altitudeHydrationMult`；
- `TrekState` 新增只读态 `highAltitudeStrain: boolean`（`state.elevationM >= 3600`）；
- **核心策略联动**：`3x` 强行军在 `3600m+` 代价剧增（`+55%`），`1x` 匀步仅 `+10%`，配合热姜茶（`thermos`）与滤芯直饮湖水形成清晰的“控速呼吸”高海拔玩法辨识度。

### 4.3 第五章全量可交互地标与事件数值表（`src/game/aotai-data.ts`）

- 新增 `CH5_INTERACTABLE_EVENTS` 并并入 `INTERACTABLE_EVENTS`；
- 同期将既有 `stone_sea_rock` 优先级下调或限制于 `z > -505`，确保第五章聚焦低氧与大爷海科考体验。

| ID | 类型 / 触发条件 | 选项（标签 / 装备需求） | 精确数值联动 |
| :--- | :--- | :--- | :--- |
| `wanxian_monolith` | 可交互（距石塔 `<= 6.5m`）<br>配图：`panoCh4StoneSea` | ① 核对万仙阵风标与冷锋方向<br>② 调整呼吸切回 1x 匀步适应稀薄空气 | ① `triggerWeatherForecast: true`, `visibility +10`, `stamina +4`<br>② `setPaceMode: 1`, `moisture -3` |
| `dayehai_overlook_board` | 可交互（距观测牌 `<= 6.5m`）<br>配图：`panoCh5Dayehai` | ① 便携滤芯直饮大爷海冰融水（需 `filter`）<br>② 进科考石屋旁扎营休整<br>③ 抄录 3590m 冰斗湖水文数据 | ① `hydration +52`, `stamina +10`, `animKind: 'filter'`<br>② `triggerCampModal: true`<br>③ `unlockAlbumId: 'album_ch5_dayehai'`, `stamina +6` |
| `ch5_wanxian_altitude` | 主线（`wanxian_array`, `minZ: -524`, `maxZ: -509`, `prio: 93`）<br>配图：`panoCh4StoneSea` | ① 立刻切 1x 深呼深吸稳住心率<br>② 停步喝热水暖肺提神（需 `thermos`）<br>③ 维持 3x 快冲一口气翻越风口 | ① `setPaceMode: 1`, `stamina +6`, `moisture -4`<br>② `consumeGear: 'thermos'`, `hydration +30`, `coreTemp +0.9`, `stamina +14`, `animKind: 'thermos'`<br>③ `stamina -18`, `hydration -12`, `moisture +14` |
| `ch5_dayehai_cirque_survey` | 支岔（距 `DAYEHAI_OVERLOOK_POS <= 8.5m`, `prio: 96`）<br>配图：`panoCh5Dayehai` | ① 用轨迹仪测绘 3590m 冰斗湖档案（需 `gps`）<br>② 在避风石屋旁驻足静赏日照金山 | ① `unlockAlbumId: 'album_ch5_dayehai'`, `stamina +12`, `coreTemp +0.4`, `animKind: 'gps'`<br>② `unlockAlbumId: 'album_ch5_dayehai'`, `stamina +8`, `moisture -5` |
| `ch5_wanxian_complete` | 里程碑（`maxZ <= -530`, `prio: 95`）<br>配图：`panoCh5Dayehai` | ① 穿上羽绒迎战终章拔仙台 3771.2m<br>② 切稳健节奏保存体力冲顶 | ① `chapterMilestone: 5`, `wearDown: true`, `stamina +6`<br>② `chapterMilestone: 5`, `setPaceMode: 1`, `hydration +6` |

---

## 五、UI / HUD / 小地图适配

### 5.1 整备页 3×2 紧凑矩阵布局（`src/pages/index/index.tsx`）

升级章节直达选择区为 `grid-cols-3 gap-1.5` 两行 3×2 紧凑矩阵（为第六章预留对称槽位，在第五章阶段第 6 格可显示锁态或占位 `终章 · 拔仙台`）：
- 第 1 行：`1·塘口` | `2·麦秸岭` | `3·水窝子`
- 第 2 行：`4·石海` | `5·万仙阵` | `6·拔仙台（待开放）`
- 顶部副标随第五章切换为 `万仙阵与大爷海 · 3545m 起攀`。

### 5.2 徒步态 HUD 与 `AlpineGpsMap.tsx` 适配

- **高原低氧警告胶囊**：`hud.highAltitudeStrain === true` 时在顶部警示条展示 `3600m+ 低氧区 · 切 1x 匀步`（琥珀金 `#F59E0B` 边框；若处于 `3x` 疾行则高亮提醒 `体耗 +55%`）。
- **泛化检视浮标 `labelMap`**：新增 `wanxian_monolith: '检视 · 万仙阵风口石塔'`、`dayehai_overlook_board: '检视 · 大爷海 3590m 观测牌'`。
- **`AlpineGpsMap.tsx`**：在主脊 `z = -530` 右侧绘制冰蓝色（`#38BDF8`）`dayehai_overlook` 观景支岔虚线，突出标注大爷海蓝圆 `3590m` 与石屋营地菱形图标。

### 5.3 `DESIGN.md` 同步

- 记录第五章 `wanxian_array` 子区拆分、大爷海观景石屋支岔与 `3600m+` 低氧耗能公式，严守零原始 CDN URL。

---

## 六、分步实施顺序与验收清单

### 6.1 改动文件清单与 5 个原子步骤

1. **步骤 1 · 拆分区域与支岔雕刻**：修改 `src/game/aotai-map.ts`（拆分 `wanxian_array`、`SIDE_BRANCHES` 加 `dayehai_overlook`、`FLAT_PADS` 防湖壁穿模、`AOTAI_CAMPS` 加 `dayehai_camp`、扩展 `nearbyInteractableId` 至 10 处）。
2. **步骤 2 · Blender 5.2.1 建模与上传**：编辑 `build_aotai_assets.py` 新增 `Landmark_Wanxian_Monolith`、`Landmark_Dayehai_StoneHut`、`Prop_Dayehai_SurveyBoard` → 导出未压缩 `aotai_landmarks.glb`（核验 `< 1.05 MB`）→ 肉眼查看预览图 → 串行 `transfer-file` 上传并更新 `src/assets/manifest.ts`。
3. **步骤 3 · 3D 摆放与净空保护**：修改 `src/lib/aotai-three.ts`（`MAX_CONTACT_SHADOWS = 1152`、`isNearExcludedArea` 保护观景台与石塔净空、摆放 3 组新地标与 4 根支岔风标旗杆）。
4. **步骤 4 · 低氧机制、五章直达与事件数据**：修改 `src/game/aotai-data.ts` 与 `src/game/trek-engine.ts`（新增 `CH5_INTERACTABLE_EVENTS`、3 个第五章事件、`altitudeFatigueMult`、`highAltitudeStrain`、`pickNextWeather` 补 `wanxian_array`、`startChapter: 1 | 2 | 3 | 4 | 5` 与防误弹预填）。
5. **步骤 5 · 3×2 矩阵 UI、HUD 与小地图冰蓝支岔**：修改 `src/pages/index/index.tsx`、`src/components/AlpineGpsMap.tsx`、`DESIGN.md`，清理 `.tmp/`。

### 6.2 验收命令与沙箱浏览器检查项

```bash
cd /Users/quanxingxiao/workspace/cineforge/douyin-cards/aotai-ridge-trek
interest-card-cli upgrade --check --json
interest-card-cli transfer-file .tmp/aotai_landmarks.glb --json
interest-card-cli push --message "第五章全量实现：万仙阵低氧雪脊与大爷海冰斗湖观景石屋" --caller-agent=antigravity --json
interest-card-cli verify --full --json
interest-card-cli preview --json
```

**沙箱浏览器专项验收清单（Console 0 Error）**：
- [ ] **整备页 3×2 矩阵**：390px 窄屏两行三列整齐对齐，无折行溢出。
- [ ] **第 5 章直达开局（`z = -506`, `D5 06:21` 黎明）**：无误弹第 1–4 章事件；积雪覆盖清晰、无植被残余，石塔在金光下剪影锐利。
- [ ] **大爷海观景石屋零穿模**：沿右侧支岔抵达 `DAYEHAI_OVERLOOK_POS`，确认石屋与木牌稳落平地、**湖岸隆起碗壁未顶穿平台**，可清晰俯瞰蓝宝石大爷海实时水波。
- [ ] **滤芯直饮与低氧区分**：观景台上使用 `filter` 成功直饮补水 `+52%`；`3600m+` HUD 正确显示低氧提示，实测 `3x` 体力衰减明显快于 `1x`。
- [ ] **水文科考解锁相册与小地图**：完成 `ch5_dayehai_cirque_survey` 正确写入 `album_ch5_dayehai`，小地图呈现冰蓝色观景支岔与 `3590m` 大爷海标注。
