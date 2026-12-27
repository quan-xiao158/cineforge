# 穿越鳌太线 · 方案 B 第二章全量详细实施计划（归档版工程规格书）

> **范围**：第二章（D2：盆景园出林线 `3250m` → 鳌山导航架 `3476m` → 西跑马梁与药王庙 `3361m` → 麦秸岭“刀劈梁” `3500m` → 水窝子入谷口 `3318m`），同步记录随本章一并上线的「物理高原蓝渐变天空 + 4 片透明实拍云层环幕 + 侧逆光锐利太阳」重构契约。
> **当前状态**：✅ **已按本规格书全量实施上线并通过沙箱验收**（提交 `0d9de0a`，详见文末实测清单）。
> **关联工程**：[aotai-ridge-trek](file:///Users/quanxingxiao/workspace/cineforge/douyin-cards/aotai-ridge-trek/)（项目 ID：`card_7723635446420622120_ext`）
> **前置基准**：共享第一章确立的 `ELEVATION_BASE_M = 2800`、`ELEVATION_SCALE = 38`、`CH1_OFFSET_Z = -150` 与三块 Z 轴无缝地形分块（`112×210`，每块 `23,843` 顶点）及 WebGL1 `7 sampler2D` 红线。

---

## 一、章节定位、已上线视觉资产与叙事体验弧线

### 1.1 已上线视觉资产清单（`src/assets/manifest.ts`）

| 资产键 / 文件 | 规格与实测体积 | 第二章用途 | 生产 / 复用方式 |
| :--- | :--- | :--- | :--- |
| `cloudRing0..3` | `4 × 1024×512` POT 透明 PNG（单张 `65–70 KB`，合计 `270 KB`） | `520m` 半径 360° 高海拔卷云/高积云透明环幕，随风缓缓飘动，晨昏染火烧云 | 内置 `image-generator` 零 API Key + `build_cloud_ring.py` 色差抠图无缝拼接 |
| `peakRing0..3` | `4 × 1024×512` POT 透明 PNG（合计 `836 KB`，来自提交 `6d4c757`） | `450m` 半径 360° 秦岭雪峰透明环幕，D2 `07:30` 触发「日照金山」暖琥珀染峰 | 复用已上线资产 |
| `glbLandmarks` | 未压缩 glTF 2.0 `.glb`（`607.0 KB`，含全 10 组地标/道具） | 增量新增 `Prop_WindFlag_Post`、`Landmark_Maijie_CairnGate`，复用 `Landmark_NavTower`、`Landmark_YaowangRuins` | Blender 5.2.1 `build_aotai_assets.py` |
| `panoCh2Nav` | `16:9` 高清实景档案图 | 鳌山导航架地标检视、刀劈梁警示检视、离林线/西跑马梁事件弹窗 1:1 展示 | 复用已上线资产 |
| `panoCh3Camp2800` | `16:9` 高清实景档案图 | 药王庙古石墙地标检视、跨越刀劈梁 D2 里程碑弹窗 1:1 展示 | 复用已上线资产 |

### 1.2 叙事与关卡体验弧线（D2：离林入脊 → 刃脊强风）

第二章是从“有树庇护的林线爬升”迈入“全暴露高寒主脊”的关键转折章，全长 `230m`（`z: -150 → -380`）：

1. **盆景园出林线（`z = -152`, `3250m`）**：作为「第 2 章直达」出生点，默认处于 **`D2 07:30` 清晨日照金山窗口**，迎着金色雪峰与温暖火烧云出发。
2. **离林线横风口（`z: -195 .. -228`, `3350m–3380m`）**：告别最后一片太白红杉掩护，首次无遮挡承受高空冷风，直接触发 `ch2_timberline_wind` 对第一章火烧坡积攒的「内层湿度」进行导热失温实战检验。
3. **鳌山导航架（`z = -238`, `3476m`）**：锈蚀钢桁架测绘塔矗立在风口，靠近浮现非阻塞按钮 `检视 · 3476m 鳌山导航架`，支持主动预报下一轮冷锋天气窗口或原地密封风帽排湿。
4. **西跑马梁开阔主脊（`z = -260`, `3422m`）**：无明显参照物的高山草甸梁顶，配合沿途交错竖立的红布条风标杆引导，触发 `ch2_xipaoma_mist` 考核离线轨迹仪 / 对讲机协同。
5. **药王庙古石墙营地（`z = -294`, `3361m`）**：青灰片岩残墙提供高遮蔽挡风面（`shelterFactor = 0.68`），靠近可检视 `yaowang_wall_shrine` 一键扎帐烤干湿衣，为翻越刀劈梁蓄能。
6. **麦秸岭“刀劈梁”南口警戒门（`z = -320`, `3465m`）**：穿过 `Landmark_Maijie_CairnGate` 双石玛尼警戒堆（净宽 `>= 5.0m`），弹出 `maijie_warning_post` 提示切回 `1x` 稳步并持双杖进入极窄段（最窄 `halfWidth = 2.25m`）。
7. **刃脊 9 级横切阵风与 D2 里程碑（`z: -320 → -380`）**：每 `10s` 触发一轮「平静 → 前摇预警 → 横切侧推脉冲」物理对抗；通过后到达 `z <= -376` 弹出 `ch2_maijie_complete` 俯瞰水窝子避风谷底，达成 `chapterMilestone: 2`。

### 1.3 抖音兴趣卡 / 个人页作品合规口径

- 延续 `RESERVE_COMPLIANCE_NOTICE`（太白山国家级自然保护区核心区严禁非法穿越 · 冰川地貌科考与防失温安全演练）；
- 麦秸岭“刀劈梁”仅模拟平衡、侧风阻力与失温风险管控，严禁出现坠崖、伤亡、血腥或惊悚渲染词，且边缘碰撞限幅确保玩家不会被推落穿模卡死。

---

## 二、空间拓扑、精确坐标与坡度契约（`src/game/aotai-map.ts`）

### 2.1 第二章 Z 轴精确关键点表（`ELEVATION_BASE_M = 2800`, `ELEVATION_SCALE = 38`）

| Z 坐标 | 关键点 / 地标 | 目标海拔 | 世界 Y (`(e-2800)/38`) | 弦坡角度 | 可走半宽 `halfWidth` | 地形平整垫 / 交互半径 |
| ---: | :--- | ---: | ---: | ---: | ---: | :--- |
| `-150` | 盆景园营地（衔接 D1） | `3250m` | `+11.84m` | — | `12.2m` | `innerR: 5.5, outerR: 12.0` |
| `-152` | 第二章直达出生点 | `~3251m` | `+11.87m` | `+0.9°` | `12.1m` | 预设 `yaw` 朝向北方 `z - 12` 切线 |
| `-178` | 高山草甸过渡段 | `3315m` | `+13.55m` | `+3.5°` | `11.4m` | 布置红布条风标杆 #1（`z = -180`） |
| `-205` | 林线出口 | `3380m` | `+15.26m` | `+3.6°` | `10.2m` | 布置风标杆 #2（`z = -204`），离开树荫 |
| `-238` | 鳌山导航架（`NAV_TOWER_POS`） | `3476m` | `+17.79m` | `+4.4°` | `7.4m` | 检视触发半径 `<= 7.8m`（`nav_tower_plaque`） |
| `-260` | 西跑马梁垭口 | `3422m` | `+16.37m` | `-3.7°` | `8.6m` | `ch2_xipaoma_mist` 核心触发带 |
| `-294` | 药王庙营地（`YAOWANG_POS`） | `3361m` | `+14.76m` | `-2.7°` | `9.8m` | 正式营地 `radiusM: 9.5`；检视半径 `<= 8.2m` |
| `-320` | 麦秸岭南口（`MAIJIE_GATE_POS`） | `3465m` | `+17.50m` | `+6.0°` | `5.6m` | 双石玛尼警戒门；检视半径 `<= 7.0m` |
| `-336` | 麦秸岭“刀劈梁”刃脊 | `3492m` | `+18.21m` | `+2.5°` | **`2.35m`** | 边缘警示阈值 `ridgeEdgeMargin <= 0.92m` |
| `-352` | 刀劈梁极窄段（`MAIJIE_PEAK_POS`） | `3500m` | `+18.42m` | `+0.8°` | **`2.25m`** | 全线最窄，9 级阵风脉冲对抗核心区 |
| `-368` | 刀劈梁北端 | `3452m` | `+17.16m` | `-4.5°` | `2.75m` | 逐渐放宽，远眺北侧落叶松谷底 |
| `-382` | 第二章终点（衔接水窝子下降口） | `3318m` | `+13.63m` | `-14.2°` | `6.4m` | `z <= -376` 触发 `ch2_maijie_complete` |

### 2.2 第二章 `AOTAI_ZONES` 子区参数表

| `id` | `index` | Z 区间 | 海拔区间 | `crosswindFactor` | `shelterFactor` | `screeFactor` | `treeFactor` | `snowBase` |
| :--- | :---: | :---: | :---: | ---: | ---: | ---: | ---: | ---: |
| `nav_tower` | `3` | `-158 .. -260` | `3280–3476m` | `0.58` | `0.28` | `0.42` | `0.22` | `0.22` |
| `yaowang_ridge` | `4` | `-260 .. -320` | `3361–3465m` | `0.46` | `0.52` | `0.35` | `0.10` | `0.26` |
| `maijie_ridge` | `5` | `-320 .. -380` | `3452–3500m` | `0.96` | `0.08` | `0.72` | `0.00` | `0.32` |

### 2.3 新增常量与 `nearbyInteractableId` 扩展契约

- 新增导出常量：`MAIJIE_GATE_POS: Vec3 = makePos(sampleRidgeCenterX(-170 + CH1_OFFSET_Z), -170 + CH1_OFFSET_Z)`（`z = -320`）；
- `resolveTrekCollision` 中 `nearbyInteractableId` 按优先级判定：
  1. `ban_sign_2560`（`<= 5.8m`）
  2. `nav_tower_plaque`（`NAV_TOWER_POS <= 7.8m`）
  3. `yaowang_wall_shrine`（`YAOWANG_POS <= 8.2m`）
  4. `maijie_warning_post`（`MAIJIE_GATE_POS <= 7.0m`）

---

## 三、3D 美术、Blender 5.2.1 增量建模与天空/云层着色器重构

### 3.1 天空系统重构（`src/lib/aotai-three.ts`）

- **移除旧贴图**：彻底删除 `skyClear` / `skyStorm` 两张 `2048×1024` 球面贴图请求与 `uClearMap` / `uStormMap` / `uDrift` 采样，杜绝竖屏仅采 `170px` 导致的云雾糊化。
- **侧逆光太阳方位角（`evaluateSkyPalette`）**：
  - `sunAzimuth = lerpNum(-1.05, 0.95, clampNum((h - 5.5) / 13.5, 0, 1))`
  - `sunElev = Math.max(0.18, sunArc * 0.80 + 0.18)`
  - `sunDir = normalize(cos(sunElev) * (sin(sunAzimuth) - 0.36), sin(sunElev), cos(sunElev) * cos(sunAzimuth) * -0.42 - 0.15)`
  - 效果：早间太阳位于左上方 `~35°–45°` 侧逆光，与 4K 秦岭雪峰贴图的受光方向严格一致，彻底消除正前方灰白大球过曝。
- **渲染分层顺序（`renderOrder`）**：
  - `skyDome`（`r = 620`, `renderOrder = -3`, `depthWrite = false`）：物理高原深钴蓝 `vec3(0.055, 0.19, 0.48)` → 中天 `vec3(0.22, 0.44, 0.74)` → 地平线融入 `uFogColor`；紧凑太阳光晕 `pow(sunDot, 28.0) * 0.42 + smoothstep(0.9985, 0.9997, sunDot) * 2.2`；保留夜空闪烁星场。
  - `cloudRingGroup`（`4` 片 `r = 520`, `y: 48..340`, `renderOrder = -2`, `transparent = true`, `depthWrite = false`）：每片仅 `1` 个 `sampler2D uCloudMap`；晨昏 `uGolden` 自动给云底（`1.0 - smoothstep(0.18, 0.72, vUv.y)`）染火烧云暖琥珀金；每帧 `cloudRingGroup.rotation.y += dtSec * lerpNum(0.0025, 0.014, pal.stormAmt)` 无缝飘动；位置跟随 `(cam.x, cam.y * 0.20, cam.z)`。
  - `peakRingGroup`（`4` 片 `r = 450`, `y: -72..195`, `renderOrder = -1`）：透明秦岭雪峰环幕叠于云层之前，底部融入冷雾与山谷云海。
  - `rangeNear`（`r = 330`, `amp = 52`, 不透明）：低调冷雾中景山腰层，衬托前后景视差。
  - **地形着色器**：严格保持 **7 个 `sampler2D`**（`uShadowMap`, `uMudDiff`, `uMeadowDiff`, `uGraniteDiff`, `uCliffDiff`, `uSnowDiff`, `uDetailNorm`）。

### 3.2 Blender 5.2.1 第二章新增模型明细（`build_aotai_assets.py`）

输出规范：无压缩 `.glb`、Y-up、底部锚定 `min_z = 0.0`、含 `COLOR_0` 顶点色分层。

| 模型名 | 实测面数 / 顶点 | 实测包围盒（Blender XYZ） | 结构部件与材质绑定 |
| :--- | :---: | :---: | :--- |
| `Prop_WindFlag_Post` | `206 tris / 125 verts` | `1.29 × 0.68 × 2.28m` | 锥形风化木杆（`Mat_WeatheredWood`）+ 顶部横撑 + 双道斜飘橙红防撕裂布条（`Mat_BeaconOrange`）+ 6 块碎石底座（`Mat_GraniteRuin`） |
| `Landmark_Maijie_CairnGate` | `272 tris / 164 verts` | `7.68 × 1.13 × 2.56m` | `x = ±3.2m` 双侧 5 层堆叠花岗岩玛尼警戒堆（净通宽 `>= 5.0m` 不挡路）+ 斜插金属警示桩（`Mat_RustedSteel`）+ 橙色警示牌面（`Mat_BeaconOrange`） |

### 3.3 第二章 3D 摆放坐标与接触阴影尺寸表

- `MAX_CONTACT_SHADOWS` 由 `960` 扩充至 `1024`；
- `Landmark_Maijie_CairnGate`：置放于 `MAIJIE_GATE_POS`（`z = -320`），按主脊切向 `atan2(-(cx(z-4) - cx(z+4)), 8)` 旋转，左右双石堆底部各添加直径 `2.2m` 接触阴影；
- `Prop_WindFlag_Post`：沿 `z = [-180, -204, -226, -252, -274, -304, -326, -346, -366, -384]`（共 10 处）按奇偶左右交错置于步道边缘 `cx ± max(1.5, halfWidth * 0.65)`（跳过排斥区），每根底座添加直径 `1.05m` 接触阴影；
- `Landmark_NavTower` / `Landmark_YaowangRuins`：保留既有坐标并绑定 `6.2m` / `7.6×5.8m` 贴地接触阴影。

---

## 四、核心生存机制落地与全量事件数值表

### 4.1 第二章直达初始化（`src/game/trek-engine.ts`）

- 签名扩展：`createTrekSession(loadout, starterBonus?, startChapter: 1 | 2 = 1)`
- 当 `startChapter === 2` 时：
  - `pos`: `z = -152`, `x = sampleRidgeCenterX(-152)`，朝向北方主脊 `z - 12`，`pitch = 0.08`；
  - `day = 2`, `hourOfDay = 7.5`（`dawn_golden` 日照金山·晨），`elevationM = 3250`；
  - `coreTempC = 36.8`, `innerMoisturePct = 18`, `stamina = 92`, `hydration = 88`, `visibility = 96`；
  - **关键防误弹修复**：预置 `triggeredEventIds: ['ch1_swollen_stream', 'ch1_huoshaopo_sweat', 'ch1_bonsai_overlook']` 与 `completedChapters: [1]`，防止直达第 2 章时在 `z = -152` 误弹第一章完成明信片弹窗。

### 4.2 麦秸岭“刀劈梁”周期性 9 级横切阵风状态机

- 在 `TrekState` 新增 `gustPhase: 'calm' | 'windup' | 'gust'`、`gustDir: -1 | 1`、`gustCycleSec: number`；
- 仅在 `zoneId === 'maijie_ridge' && !shelteredByTent` 时激活 `10.0s` 周期（离开立即归零复位）：
  - `0.0s – 4.0s` → `calm`（安全通过窗口）；
  - `4.0s – 6.5s` → `windup`（前摇预警，`cameraShake >= 0.09`）；
  - `6.5s – 10.0s` → `gust`（强侧推脉冲，每周期结束 `gustDir` 左右翻转）；
- 侧推速度公式（经 `resolveTrekCollision` 限幅不穿模）：
  $$\Delta v_x = \text{gustDir} \times 1.45 \times (\text{hasPoles} ? 0.45 : 1.0) \times (\text{pace} = 1 ? 0.65 : (\text{pace} = 3 \land !\text{hasPoles} ? 1.28 : 1.0))$$
  - 实测极值：`1x + 双杖` 降至 **`0.42 m/s`**（稳如磐石）；`3x 无杖` 飙升至 **`1.86 m/s`** 并叠加 `cameraShake = 0.34`。

### 4.3 `TrekEventChoice` 扩展与第二章 6 个事件精确数值表

- 扩展字段：`setPaceMode?: 1 | 2 | 3`、`triggerWeatherForecast?: boolean`；
- 合并导出 `INTERACTABLE_EVENTS = { ...CH1_INTERACTABLE_EVENTS, ...CH2_INTERACTABLE_EVENTS }`。

| ID | 类型 / 触发条件 | 选项（标签 / 条件） | 精确数值联动 |
| :--- | :--- | :--- | :--- |
| `nav_tower_plaque` | 可交互（距导航架 `<= 7.8m`）<br>配图：`panoCh2Nav` | ① 测绘当前风速并预报冷锋窗口<br>② 原地拉紧硬壳风帽排湿整备 | ① `triggerWeatherForecast: true`, `stamina +4`, `animKind: 'gps'`<br>② `moisture -4`, `visibility +6` |
| `yaowang_wall_shrine` | 可交互（距药王庙 `<= 8.2m`）<br>配图：`panoCh3Camp2800` | ① 借残墙背风扎帐排湿休整<br>② 核对坐标继续扑向麦秸岭 | ① `triggerCampModal: true`<br>② `stamina +4` |
| `maijie_warning_post` | 可交互（距南口 `<= 7.0m`）<br>配图：`panoCh2Nav` | ① 切回 1x 稳步并压低重心<br>② 确认风向周期直接踏入刃脊 | ① `setPaceMode: 1`, `animKind: 'poles'`<br>② 保持当前配速进入脉冲段 |
| `ch2_timberline_wind` | 主线（`nav_tower`, `z: -195..-228`, `prio: 93`）<br>配图：`panoCh2Nav` | ① 加穿羽绒阻隔风寒（需 `down`）<br>② 切 1x 稳步散热排湿<br>③ 不调整顶风快步赶路 | ① `wearDown: true`, `coreTemp +0.3`<br>② `setPaceMode: 1`, `moisture -8`, `stamina -4`<br>③ `coreTemp -0.5`, `stamina -10` |
| `ch2_xipaoma_mist` | 主线（`yaowang_ridge`, `z: -252..-282`, `prio: 87`）<br>配图：`panoCh2Nav` | ① 离线轨迹仪核对红布条（需 `gps`）<br>② 对讲机核实冷锋时间（需 `radio`）<br>③ 低头盲追模糊草径 | ① `visibility +14`, `stamina -3`, `animKind: 'gps'`<br>② `triggerWeatherForecast: true`, `visibility +10`<br>③ `stamina -12`, `coreTemp -0.3` |
| `ch2_maijie_complete` | 里程碑（`maxZ: -376`, `prio: 95`）<br>配图：`panoCh3Camp2800` | ① 降入水窝子营地补水排湿<br>② 保持节奏直下水窝子与白云峡口 | ① `chapterMilestone: 2`, `triggerCampModal: true`<br>② `chapterMilestone: 2`, `stamina +6` |

---

## 五、UI / HUD / 设计稿适配（`src/pages/index/index.tsx` & `DESIGN.md`）

1. **整备页章节直达双胶囊**：在标题行与合规条之间插入 `第1章 · 塘口密林 1800m` / `第2章 · 导航架与麦秸岭 3250m` 等宽切换，顶部定位副标同步随 `chapterSelect` 刷新。
2. **泛化非阻塞地标检视浮标**：通过 `labelMap` 映射 4 处地标（危险段 `ban_sign_2560` / `maijie_warning_post` 用红框警示，科考营地段用琥珀框）。
3. **阵风前摇与强推警示条**：`gustPhase !== 'calm'` 时在 `nearCliffEdge` 上方渲染方向箭头提示条（`windup` 琥珀预警、`gust` 红底脉冲提示“切 1x 持双杖稳住中轴”）。
4. **`DESIGN.md` 与 `visual_upgrade_backlog.md` 同步**：补录物理高原蓝天 + 4 片透明云层环幕与第二章精修说明，标记天空系统已完成，严守零原始 CDN URL。

---

## 六、分步实施记录与实测验收清单

### 6.1 改动文件清单（提交 `0d9de0a`）
- `src/assets/manifest.ts`（新增 `cloudRing0..3`，更新 `glbLandmarks`）
- `src/game/aotai-map.ts`（`MAIJIE_GATE_POS`、4 地标 `nearbyInteractableId`）
- `src/game/aotai-data.ts`（`CH2_INTERACTABLE_EVENTS`、3 个第二章事件与字段扩展）
- `src/game/trek-engine.ts`（`startChapter`、防误弹预填、10s 阵风脉冲、`setPaceMode` / `triggerWeatherForecast`）
- `src/lib/aotai-three.ts`（物理蓝天、侧逆光太阳、4 片透明云环、风标杆 & 警戒门实例化及接触阴影）
- `src/pages/index/index.tsx`（整备双章直达、泛化检视浮标、阵风警示条）
- `DESIGN.md`、`docs/visual_upgrade_backlog.md`、`docs/plan_b_chapter_3.md`

### 6.2 实测验收通过项
- [x] `Blender 5.2.1` 导出 `aotai_landmarks.glb`（`607.0 KB`，全 10 模型 `min_z = 0.0`），预览图 `Prop_WindFlag_Post.png` / `Landmark_Maijie_CairnGate.png` 无破面。
- [x] `cloud_ring_0..3.png`（合计 `270 KB`）经 `qa_cloud_ring_360.jpg` 核验无缝零蓝边，串行上传一次成功。
- [x] `interest-card-cli push` + `verify --full --json` 全量通过（地形严格保持 `7 sampler2D`）。
- [x] 沙箱浏览器截图目视验收通过（Console **0 Error**）：
  - `ch2_prep.png`：双章切换胶囊无溢出、高空巡航雪峰与蓝天清晰。
  - `ch1_sky_check.png`：正前方白球过曝彻底消失，钴蓝晴空 + 透明白卷云 + 4K 雪峰通透自然。
  - `ch2_golden_start.png`：修复误弹第一章完成弹窗后，`D2 07:32 · 日照金山·晨 · 3251m` 无遮挡呈现金色雪峰与暖光云带。
- [x] 真机预览二维码已刷新（`card-preview-qr.png`，有效期至 12 月 28 日 15:47）。
