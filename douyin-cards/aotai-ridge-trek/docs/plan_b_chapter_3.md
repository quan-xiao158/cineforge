# 穿越鳌太线 · 方案 B 第三章全量详细实施计划

> **范围**：第三章（D3：水窝子避风营地 `3100m` & 白云峡安全下撤口 `3042m` → 飞机梁爬升前缘 `3255m`），承接第二章麦秸岭“刀劈梁”陡降入谷，重点塑造**「活水补给 × 低谷冷湖夜寒 × 理性安全下撤仪式」**的体验高峰，并为第四章九重石海做好过渡铺垫。
> **当前状态**：仅落盘施工级计划文档，**尚未修改第三章业务源码、未新增 Blender 资产、未改动 `scripts/` 或 `server/scripts/` 受保护脚本**。待审阅确认后即可按第六章顺序施工。
> **关联工程**：[aotai-ridge-trek](file:///Users/quanxingxiao/workspace/cineforge/douyin-cards/aotai-ridge-trek/)（项目 ID：`card_7723635446420622120_ext`）
> **前置基准**：复用 `ELEVATION_BASE_M = 2800`、`ELEVATION_SCALE = 38`、`CH1_OFFSET_Z = -150`、物理高原蓝天与透明云层环幕、4K 秦岭雪峰透明环幕、WebGL1 `7 sampler2D` 地形着色器及 `MAX_CONTACT_SHADOWS = 1024`。

---

## 一、章节定位、素材复用清单与叙事体验弧线

### 1.1 复用已定稿视觉素材清单（零新增图片流量）

本章主打高效复用既有已质检素材，仅增量更新 `aotai_landmarks.glb`（无需调用任何生图 API 或增加图片下载体积）：

| 资产键 / 文件 | 规格与来源 | 第三章用途 | 状态 |
| :--- | :--- | :--- | :--- |
| `panoCh1Stream` | `16:9` 高清实景档案图 | 水窝子活水山涧地标检视弹窗（`shuowozi_spring`）1:1 展示 | 复用已有 |
| `panoCh3Camp2800` | `16:9` 高清实景档案图 | 白云峡下撤口路牌检视、冷湖夜寒预警、D3 拔营里程碑弹窗 1:1 展示 | 复用已有 |
| `texWeatheredWoodDiff` / `Norm` | `1024×1024` POT 无缝贴图 | 绑定 `Landmark_Baiyun_Signpost` 与 `Landmark_Baiyun_StationMark` 风化木构 | 复用已有 |
| `texGraniteDiff` / `Norm` | `1024×1024` POT 无缝贴图 | 绑定 `Prop_Camp_FireRing` 围石灶台与路牌石基 | 复用已有 |
| `glbLandmarks`（待增量导出） | 未压缩 `.glb`（目标 `< 850 KB`） | 新增 3 组第三章细节模型，保留既有全 10 组模型不变 | 施工时更新 |
| `streamMat` 着色器代码 | `1 Draw Call` 纯数学菲涅尔波纹 | 在水窝子营地西侧复用铺设 `14m × 3.2m` 活水山涧反光浅带 | 零贴图复用 |

*(可选增强：若后续期望为水窝子提供专属独有剧照，可通过零付费 `image-generator` 补一张「落叶松避风谷底帐篷与清晨溪流雾气」16:9 图，但不作为本章阻塞项。)*

### 1.2 叙事与关卡体验弧线（D3：险峰降谷 → 避风休整 → 留守或回家）

第三章是全 6 章中最具情绪缓冲与价值观厚度的枢纽章，与第二章高频狂风形成强烈节奏反差（`z: -380 → -425`，另含 `23m` 白云峡下撤支岔）：

1. **陡降入谷（`z: -380 → -392`, `3318m → 3150m`）**：脱离麦秸岭强横风脉冲后沿陡坡扎入太白落叶松避风谷底，耳畔阵风骤然沉寂，阳光穿过林冠斜洒在碎石营地上。
2. **水窝子活水山涧补给（`z = -400`, `x = cx - 4.2`）**：全线除大爷海外最珍贵的活水点。西侧铺设清冽反光山涧带，靠近弹出 `检视 · 水窝子活水山涧`，首次充分激活「便携净水滤芯」直饮与「气罐炉 + 钛锅」烧沸热姜茶联动。
3. **营地灶台与避风帐篷烟火气（`z = -402`, `3100m`）**：永久探险帐篷旁新增围石灶台与干枝钛锅静物（`Prop_Camp_FireRing`），营造“秦岭最经典宿营节点”真实氛围。
4. **白云峡保护站下撤岔口（`z = -404`, `x = cx + 4.2 → cx + 23`）**：双柱风化木框橙白指向牌清晰指向右侧林道（`+X` 方向 `23m`）。选择沿支岔走到终点保护站界桩，触发专属 `ch3_baiyun_farewell` 收官仪式并授予 **A 级「敬畏自然者」**称号。
5. **低谷冷湖辐射降温守夜（`z: -396 .. -412`, 傍晚/寒夜）**：教学户外反直觉规律——“山谷虽避横风（`shelterFactor = 0.88`），但晴夜冷空气下沉形成**冷湖效应**，谷底反而比半山更冷 `2.8℃–4.2℃`！”触发 `ch3_valley_cold_pool` 引导玩家扎帐、睡袋与炉头烤湿衣。
6. **拔营北上出谷（`z = -425`, `3255m`）**：告别最后一片遮蔽林荫陡攀出谷，前方地平线突然铺开无树荒凉的飞机梁与花岗岩巨石群，触发 `ch3_shuowozi_depart` 达成 `chapterMilestone: 3`，顺势开启第四章九重石海。

### 1.3 抖音兴趣卡 / 个人页作品合规口径

- 本章承担全作品**核心正向价值观高光**：明确肯定在白云峡主动评估体能/天气后**安全下撤**同样是高水准户外决策（授予 A 级称号与“山永远在那里，平安归家才是完整旅程”结语），严禁把“硬闯冲顶”包装为唯一正确选项。
- 严禁出现任何失联、冻伤细节或违规引导内容，全程延续 `RESERVE_COMPLIANCE_NOTICE` 科考与安全演练口径。

---

## 二、空间拓扑、支岔坐标与坡度契约（`src/game/aotai-map.ts`）

### 2.1 第三章主脊与白云峡支岔精确坐标表（`ELEVATION_BASE_M = 2800`, `ELEVATION_SCALE = 38`）

| 坐标位置 | 关键点 / 地标 | 目标海拔 | 世界 Y (`(e-2800)/38`) | 弦坡角度 | 可走半宽 `halfWidth` | 地形平整垫 / 交互触发 |
| :--- | :--- | ---: | ---: | ---: | ---: | :--- |
| `z = -380` | 第三章入口（衔接麦秸岭北降） | `3318m` | `+13.63m` | `-14.2°` | `6.4m` | 脱离 `maijie_ridge` 阵风脉冲 |
| `z = -384` | **第三章直达出生点** | `~3288m` | `+12.84m` | `-11.2°` | `7.1m` | 预设 `yaw` 朝南偏正北下谷俯瞰水窝子 |
| `z = -400, x = cx - 4.2` | 水窝子活水山涧（`SHUOWOZI_SPRING_POS`） | `~3104m` | `+8.00m` | — | `11.5m` | 溪流平面中心，检视触发半径 `<= 6.5m` |
| `z = -402` | 水窝子避风营地（`SHUOWOZI_CAMP_POS`） | `3100m` | `+7.89m` | `-16.0°` | **`11.8m`** | 正式营地 `radiusM: 12.0`、`shelterFactor: 0.88`、`hasWater: true` |
| `z = -404, x = cx + 4.2` | 白云峡下撤路牌（`BAIYUN_SIGN_POS`） | `3102m` | `+7.95m` | — | 支岔口 | 实体指向牌立于右侧，检视半径 `<= 5.8m` |
| `z = -404, x = cx + 23` | 白云峡保护站终点（`BAIYUN_EXIT_POS`） | `3042m` | `+6.37m` | `-3.9°` | `4.0m` 宽 | 保护站界桩，触发半径 `nearBaiyunExit <= 6.2m` |
| `z = -425` | 北上出谷口（衔接第四章飞机梁） | `3255m` | `+11.97m` | `+10.1°` | `8.8m` | `z <= -422` 触发 `ch3_shuowozi_depart` |

### 2.2 子区参数核验（现有 `AOTAI_ZONES` 无需改动区间）

| `id` | `chapterIndex` | Z 区间 | 海拔区间 | `crosswindFactor` | `shelterFactor` | `screeFactor` | `treeFactor` | `snowBase` |
| :--- | :---: | :---: | :---: | ---: | ---: | ---: | ---: | ---: |
| `shuowozi_camp` | `3` | `-380 .. -425` | `3100–3320m` | `0.22` | **`0.86`** | `0.22` | `0.85` | `0.18` |

### 2.3 新增导出常量与碰撞判定扩展

1. 在 `src/game/aotai-map.ts` 新增导出：
   - `export const SHUOWOZI_SPRING_Z = -400`
   - `export const SHUOWOZI_SPRING_POS: Vec3 = makePos(sampleRidgeCenterX(SHUOWOZI_SPRING_Z) - 4.2, SHUOWOZI_SPRING_Z)`
   - `export const BAIYUN_SIGN_POS: Vec3 = makePos(BAIYUN_START_X + 4.2, BAIYUN_START_Z)`
2. `resolveTrekCollision` 中扩展：
   - **`inStreamZone`**：除第一章 `STREAM_Z` 外，兼容水窝子活水山涧范围（`Math.hypot(bestX - SHUOWOZI_SPRING_POS.x, bestZ - SHUOWOZI_SPRING_Z) <= 5.2`），以便踩入浅滩同样触发湿鞋反馈与滤芯直饮提示。
   - **`nearbyInteractableId`**（按优先级判定）：
     1. `ban_sign_2560`（`<= 5.8m`）
     2. `nav_tower_plaque`（`<= 7.8m`）
     3. `yaowang_wall_shrine`（`<= 8.2m`）
     4. `maijie_warning_post`（`<= 7.0m`）
     5. **`shuowozi_spring`**（`<= 6.5m`）
     6. **`baiyun_exit_sign`**（`<= 5.8m`）
3. `isNearExcludedArea`（在 `aotai-three.ts`）：补充 `SHUOWOZI_SPRING_POS`（`r = 4.2m`）与 `BAIYUN_SIGN_POS`（`r = 3.2m`），避免树木或石块穿插路牌与溪流。

---

## 三、3D 美术、Blender 5.2.1 增量建模与水窝子溪流着色器

### 3.1 WebGL1 硬约束与容量核查

- **地形着色器**：严格保持 **7 个 `sampler2D`** 不变；
- **接触阴影池**：现有 `MAX_CONTACT_SHADOWS = 1024`，本章仅新增 `4` 个接触阴影实例（路牌 ×1、灶台 ×1、保护站界桩 ×1、水窝子西侧石岸 ×1），裕度极充足；
- **GLB 总体积预算**：现有 `aotai_landmarks.glb` 为 `607.0 KB`，预计新增 3 组低面模型合计 `~80–110 KB`，导出后须 **`<= 750 KB`**（远低于 `< 850 KB` 红线）。

### 3.2 第三章新增 Blender 5.2.1 细节模型明细（`build_aotai_assets.py`）

输出规范：无压缩 `.glb`、Y-up、底部锚定 `min_z = 0.0`、含 `COLOR_0` 顶点色分层，全部复用既有材质池。

| 模型名 | 预算面数 | 包围盒目标（Blender XYZ） | 结构部件与材质绑定 |
| :--- | :---: | :---: | :--- |
| `Landmark_Baiyun_Signpost` | `240 tris` | `1.8 × 0.45 × 2.35m` | 双圆木立柱（`Mat_WeatheredWood`）+ 横置风化木牌 + 右向尖角橙色下撤指示箭头（`Mat_BeaconOrange`）+ 底座碎石领圈（`Mat_GraniteRuin`），明确朝向 `+X` 白云峡下撤林道 |
| `Prop_Camp_FireRing` | `280 tris` | `1.8 × 1.8 × 0.55m` | 10 块环状干砌花岗岩避风石灶（`Mat_GraniteRuin`）+ 交错干枯松枝（`Mat_CharredTimber`）+ 中央微暗灰烬石床 + 金属矮支架与钛水壶（`Mat_RustedSteel`） |
| `Landmark_Baiyun_StationMark` | `260 tris` | `2.2 × 0.65 × 2.15m` | 保护站花岗岩基座界桩（`Mat_GraniteRuin`）+ 刷漆防腐木警示框（`Mat_WeatheredWood`）+ 醒目橙标应急定位顶灯（`Mat_BeaconOrange`），赋予玩家主动撤离抵达终点的强烈仪式感 |

### 3.3 水窝子 3D 摆放、溪流着色器与接触阴影表

| 实例 | 精确放置坐标 | 朝向旋转 | 接触阴影尺寸 |
| :--- | :--- | :--- | :--- |
| `Landmark_Baiyun_Signpost` | `BAIYUN_SIGN_POS`（`z = -404`, `x = cx + 4.2`） | `ry = -Math.PI / 2`（箭头正对 `+X` 支岔） | `2.0 × 1.3m` |
| `Prop_Camp_FireRing` | `SHUOWOZI_CAMP_POS` 偏移 `(-1.0, +0.9)`（紧邻现有永久帐篷） | `ry = 0.4` | `2.1 × 2.1m` |
| `Landmark_Baiyun_StationMark` | `BAIYUN_EXIT_POS`（`z = -404`, `x = cx + 23`） | `ry = -Math.PI / 2`（正对走来的撤离玩家） | `2.4 × 1.6m` |
| 水窝子活水浅流（复用 `streamMat`） | `SHUOWOZI_SPRING_POS`（`y + 0.14`） | `PlaneGeometry(14, 3.2)` 顺谷底轻斜 `ry = 0.18` | 无需（半透明贴地水面） |

> 注：将原第一章 `streamMat` 抽取为共享材质实例（保持 `1` 个 `uniform` 组实时同步时间/太阳/天空色），水窝子仅多 `1` 个 `Mesh`（`1 Draw Call`，零额外着色器编译开销、零额外纹理）。

---

## 四、核心生存机制落地与全量事件数值表

### 4.1 第三章直达初始化（`src/game/trek-engine.ts`）

- 扩展参数签名：`createTrekSession(loadout, starterBonus?, startChapter: 1 | 2 | 3 = 1)`
- 当 `startChapter === 3` 时：
  - `pos`: `z = -384`, `x = sampleRidgeCenterX(-384)`，`yaw` 对准 `z = -402` 水窝子营地方向，`pitch = -0.06`（轻俯视落叶松谷底）；
  - `day = 3`, `hourOfDay = 15.6`（`15:36` 午后斜阳入谷，约 `20–30s` 内过渡到傍晚冷湖降温，最易体验四步宿营）；
  - `elevationM = 3288`, `coreTempC = 36.4`, `innerMoisturePct = 32`, `stamina = 78`, `hydration = 64`, `visibility = 92`；
  - **防误弹预置**：`triggeredEventIds` 预填第 1–2 章所有一次性事件 ID（`ch1_swollen_stream`, `ch1_huoshaopo_sweat`, `ch1_bonsai_overlook`, `ch2_timberline_wind`, `ch2_xipaoma_mist`, `ch2_maijie_complete`），`completedChapters: [1, 2]`；
  - 初始日志：`D3 15:36 陡降进入水窝子落叶松谷底！西侧有活水山涧，右侧直通白云峡安全下撤口。`

### 4.2 新增物理机制：「低谷冷湖辐射降温效应」（`computeAmbientTempC`）

虽水窝子 `shelterFactor = 0.86` 大幅挡住了麦秸岭横风，但晴朗/薄雾傍晚与长夜会出现典型高山谷底冷空气下沉聚集（Cold-Air Pooling）：

```ts
// 在 trek-engine.ts stepTrek3D 或 computeAmbientTempC 中增量叠加：
const inValleyColdPool =
  zone.id === 'shuowozi_camp' && (hourOfDay >= 17.5 || hourOfDay < 6.5)
const coldPoolDropC = inValleyColdPool
  ? weather === 'blizzard'
    ? 1.6 // 阴雪云层阻断部分辐射降温
    : 3.4 // 晴夜无云强辐射降温，谷底体感骤冷 -3.4℃
  : 0
```

- **核心玩法联动**：
  - 未搭帐篷且湿度 `> 40%` 停留冷湖时段 → HUD 弹出冰蓝提示 `谷底冷湖降温 -3.4℃ · 速搭帐烘湿`；
  - 搭好四季帐（隔风 `85%`）+ 气罐炉煮沸（湿度 `-30% / -45%`）+ `-15℃` 羽绒睡袋过夜，可将低温险境转化为极其舒服的休整窗口。
- `TrekState` 同步新增只读布尔状态 `inColdPool: boolean`，供 HUD 徽标渲染。

### 4.3 第三章全量可交互地标与事件数值表（`src/game/aotai-data.ts`）

- 新增 `CH3_INTERACTABLE_EVENTS` 并并入 `INTERACTABLE_EVENTS`；
- 同期优化既有 `shuowozi_retreat`（保持兼容，赋予 `priority: 89`，避免与白云峡路牌重复同时弹）。

| ID | 类型 / 触发条件 | 选项（标签 / 装备需求） | 精确数值联动 |
| :--- | :--- | :--- | :--- |
| `shuowozi_spring` | 可交互（距山涧 `<= 6.5m`）<br>配图：`panoCh1Stream` | ① 滤芯直饮甘冽雪水（需 `filter`）<br>② 气罐炉+钛锅烧沸热姜茶（需 `stove`+`pot`）<br>③ 捧起冷雪水应急浅饮 | ① `hydration +50`, `stamina +10`, `animKind: 'filter'`<br>② `hydration +38`, `coreTemp +1.0`, `moisture -12`, `animKind: 'stove'`<br>③ `hydration +20`, `coreTemp -0.4`, `moisture +4` |
| `baiyun_exit_sign` | 可交互（距路牌 `<= 5.8m`）<br>配图：`panoCh3Camp2800` | ① 顺白云峡林道平安撤离（推荐）<br>② 留守水窝子扎营评估明日天气 | ① `triggerRetreat: true`（结算 **A 级「敬畏自然者」**）<br>② `triggerCampModal: true` |
| `ch3_valley_cold_pool` | 主线（`shuowozi_camp`, `minHourOfDay: 17.2` 或 `maxHourOfDay: 6.5`, `prio: 91`）<br>配图：`panoCh3Camp2800` | ① 立即搭四季帐并点炉烘衣<br>② 加穿羽绒服守住核心体温（需 `down`）<br>③ 省下气量干扛谷底夜寒 | ① `triggerCampModal: true`, `moisture -6`<br>② `wearDown: true`, `coreTemp +0.4`<br>③ `coreTemp -0.75`, `stamina -10` |
| `ch3_baiyun_farewell` | 支岔终点仪式（`nearBaiyunExit === true`, `prio: 99`）<br>配图：`panoCh3Camp2800` | ① 抵达白云峡保护站，平安结束演练<br>② 临时折返回营地继续观察 | ① `triggerRetreat: true`（A 级「敬畏自然者」高评结语）<br>② `stamina -4`（退回支岔继续） |
| `ch3_shuowozi_depart` | 里程碑（`maxZ <= -422`, `prio: 94`）<br>配图：`panoCh4StoneSea` | ① 切稳健配速迎战飞机梁与石海<br>② 回头扎好防风拉链直接强推 | ① `chapterMilestone: 3`, `setPaceMode: 1`, `stamina +5`<br>② `chapterMilestone: 3`, `coreTemp -0.15` |

---

## 五、UI / HUD / 小地图适配

### 5.1 整备页三章直达排版（`src/pages/index/index.tsx`）

为防止 `390px` 窄屏三列按钮文字折行，改用紧凑 **3 列短标签胶囊**（或 `flex-wrap`）：
- `第1章·塘口`（副标 `1800m`）
- `第2章·麦秸岭`（副标 `3250m`）
- `第3章·水窝子`（副标 `3100m`）
- 顶部场景副标同步动态切换为 `水窝子 3100m · 营地与白云峡下撤口`。

### 5.2 徒步态 HUD 与 `AlpineGpsMap.tsx` 适配

- **新增冷湖降温冰蓝徽标**：当 `hud.inColdPool === true` 且未进帐篷时，在警示区渲染 `谷底冷湖降温 -3.4℃ · 速扎营排湿`（冷冰蓝边框 `#38BDF8`）。
- **泛化检视浮标 `labelMap`**：新增 `shuowozi_spring: '检视 · 水窝子活水山涧'`（蓝青框）、`baiyun_exit_sign: '检视 · 白云峡下撤口路牌'`（翡翠绿框 `#34D399`，强化安全出口正向指引）。
- **`AlpineGpsMap.tsx`**：将白云峡支岔虚线及终点图标显式渲染为安全翡翠绿 `#34D399` + 短标注 `撤`，与主脊冲锋橙红线形成直观视觉对比。

### 5.3 `DESIGN.md` 同步

- 仅补充第三章新增 3 组 Blender 道具与低谷冷湖机制记录，**严禁写入任何原始 CDN URL**。

---

## 六、分步实施顺序与验收清单

### 6.1 改动文件清单与 5 个原子步骤

1. **步骤 1 · 地图常量与支岔判定**：修改 `src/game/aotai-map.ts`（新增 `SHUOWOZI_SPRING_POS`、`BAIYUN_SIGN_POS`，扩展 `inStreamZone` 与 `nearbyInteractableId` 6 地标优先级）。
2. **步骤 2 · Blender 5.2.1 建模与上传**：编辑 `build_aotai_assets.py` 新增 `Landmark_Baiyun_Signpost`、`Prop_Camp_FireRing`、`Landmark_Baiyun_StationMark` → 导出未压缩 `aotai_landmarks.glb`（核验 `< 850 KB`）→ 目视查看 3 张预览图 → 串行 `transfer-file` 上传并更新 `src/assets/manifest.ts`。
3. **步骤 3 · 3D 摆放与复用溪流平面**：修改 `src/lib/aotai-three.ts`（放置 3 组新地标及贴地接触阴影、复用 `streamMat` 在 `SHUOWOZI_SPRING_POS` 渲染活水山涧、更新 `isNearExcludedArea`）。
4. **步骤 4 · 冷湖效应、三章直达与事件数据**：修改 `src/game/aotai-data.ts` 与 `src/game/trek-engine.ts`（新增 `CH3_INTERACTABLE_EVENTS`、3 个第三章专属/支岔事件、`inColdPool` 与冷湖 `-3.4℃` 降温公式、`startChapter: 1 | 2 | 3` 与防误弹预填）。
5. **步骤 5 · UI、地图绿标与设计稿同步**：修改 `src/pages/index/index.tsx`、`src/components/AlpineGpsMap.tsx`、`DESIGN.md`，清理 `.tmp/`。

### 6.2 验收命令与沙箱浏览器检查项

```bash
cd /Users/quanxingxiao/workspace/cineforge/douyin-cards/aotai-ridge-trek
interest-card-cli upgrade --check --json
interest-card-cli transfer-file .tmp/aotai_landmarks.glb --json
interest-card-cli push --message "第三章全量实现：水窝子营地、活水山涧与白云峡安全下撤口" --caller-agent=antigravity --json
interest-card-cli verify --full --json
interest-card-cli preview --json
```

**沙箱浏览器专项验收清单（Console 0 Error）**：
- [ ] **整备页三章胶囊**：390px 宽度下 3 枚章节按钮无折行、无溢出裁切。
- [ ] **第 3 章直达开局（`z = -384`, `D3 15:36`）**：无误弹第 1/2 章弹窗；落叶松避风谷底视角可见永久帐篷、围石灶台与远处反光山涧。
- [ ] **活水山涧与滤芯互动**：靠近弹出蓝青色 `检视 · 水窝子活水山涧`，点击显示 `panoCh1Stream` 1:1 实景弹窗，炉头煮茶正确同时降湿回温补水。
- [ ] **白云峡安全下撤分支**：路牌橙色箭头清晰指向 `+X` 右侧支岔，小地图呈现绿色「撤」标识，沿支岔走到界桩触发 `ch3_baiyun_farewell` 正确结算 A 级「敬畏自然者」。
- [ ] **冷湖降温守夜**：调至傍晚/扎营时正确显现 `谷底冷湖降温 -3.4℃` 提示，搭帐烘湿能稳定逆转低温。
