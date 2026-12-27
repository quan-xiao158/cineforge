# 穿越鳌太线 · 方案 B 第四章全量详细实施计划

> **范围**：第四章（D4：水窝子北出谷口 `3255m` → 飞机梁垭口 `3481m` → 九重石海 `3540m` & 左侧迷途死胡同支岔 → 石海避风石阵营地 `3518m` → 万仙阵前缘 `3540m`）。
> **定位**：全线最硬核的**「裸岩巨石冰壳失衡 × 浓雾死胡同导航」**双高压考验章，为第五章万仙阵雪坡与大爷海冰斗湖蓄势。
> **当前状态**：仅落盘施工级计划文档，**尚未修改第四章业务源码、未新增第四章 Blender 资产、未改动 `scripts/` 或 `server/scripts/` 受保护脚本**。
> **关联工程**：[aotai-ridge-trek](file:///Users/quanxingxiao/workspace/cineforge/douyin-cards/aotai-ridge-trek/)（项目 ID：`card_7723635446420622120_ext`）
> **前置基准**：共享 `ELEVATION_BASE_M = 2800`、`ELEVATION_SCALE = 38`、`CH1_OFFSET_Z = -150`、物理高原蓝天与透明云层环幕、4K 秦岭雪峰环幕及 WebGL1 `7 sampler2D` 地形着色器。

---

## 一、章节定位、素材复用清单与叙事体验弧线

### 1.1 复用已定稿视觉素材清单（零新增图片流量）

本章核心美术视觉依托已有 `glbRocks` 密布巨石簇与高清实景档案，仅增量导出新版 `aotai_landmarks.glb`：

| 资产键 / 文件 | 规格与来源 | 第四章用途 | 状态 |
| :--- | :--- | :--- | :--- |
| `panoCh4StoneSea` | `16:9` 高清实景档案图 | 飞机梁地标、石海避风环、冰壳松石与万仙阵 D4 里程碑弹窗 1:1 展示 | 复用已有 |
| `panoCh2Nav` | `16:9` 高清实景档案图 | 迷途死胡同支岔雾区纠偏事件弹窗 1:1 展示 | 复用已有 |
| `glbRocks` | 现有未压缩 `.glb`（花岗岩 A/B、片麻岩板、碎石簇） | 在 `z: -425 .. -505` 高密度散播第四纪冰川巨石群 | 复用已有 |
| `texGraniteDiff` / `Norm`、`texSnowDiff` | `512–1024` POT 无缝贴图 | 绑定第四章 3 组新花岗岩/冰壳地标模型与石海地形积雪层 | 复用已有 |
| `glbLandmarks`（待增量导出） | 未压缩 `.glb`（目标 `< 950 KB`） | 新增 `Landmark_Feijiliang_Cairn`、`Landmark_StoneSea_ShelterRing`、`Prop_IceSlab_Hazard` | 施工时更新 |

### 1.2 叙事与关卡体验弧线（D4：出谷登石海 → 冰壳失衡 → 雾区死胡同）

第四章全长 `80m` 主脊（`z: -425 → -505`）外加左侧 `26m` 迷途死胡同支岔（`mist_deadend`），节奏紧凑压迫感极强：

1. **出谷急升飞机梁（`z: -425 → -455`, `3255m → 3481m`）**：彻底告别最后一棵落叶松，在 `11.2°` 碎石陡坡上直面 `crosswindFactor = 0.74` 强冷风，触发 `ch4_feijiliang_ascent` 考核爬坡呼吸补水与冰爪准备。
2. **飞机梁垭口科考石台（`z = -455`, `3481m`）**：全线视野最开阔的巨石垭口，靠近弹出 `检视 · 3481m 飞机梁石台`，遥望前方延绵不绝的灰色九重石海。
3. **九重石海冰壳松石区（`z: -455 → -476`, `3481m → 3508m`）**：零植被裸岩冰川遗迹，路面覆有薄冰光泽岩板（`Prop_IceSlab_Hazard`）；**无十齿冰爪（`crampons`）时打滑频率提升 `1.6×`**，持双杖（`poles`）可大幅降低失衡。
4. **飞雪迷途死胡同支岔（`z = -474`, 向 `-X` 偏西北 `26m`）**：支岔口故意插立斜倾褪色旧布条形成视觉误导；若无离线轨迹仪（`gps`）盲走入内，终将被巨石封堵在 `DEAD_END_MIST_POS` 并触发 `ch4_deadend_trap` 实战教训与折返扣费。
5. **石海避风石阵环营地（`z = -488`, `x = cx + 4.5`, `3518m`）**：冲顶拔仙台前最后一座正式营地（`stone_sea_camp`）。现场实装半封闭干砌花岗岩环形避风石墙（`Landmark_StoneSea_ShelterRing`），玩家在石圈内扎帐正好严丝合缝，极具户外真实代入感！
6. **万仙阵入口 D4 里程碑（`z = -505`, `3540m`）**：穿过密集石海前缘进入高海拔雪岩混合区，触发 `ch4_stone_sea_complete`（`chapterMilestone: 4`），远眺第五章大爷海冰斗湖与拔仙台主峰方向。

### 1.3 抖音兴趣卡 / 个人页作品合规口径

- 严格限定为“第四纪冰川搬运巨石地貌科考与无地标雾区导航安全演练”；
- 严禁出现落石砸伤、滑坠骨折、迷途遇难等负面惊悚描写；死胡同支岔统一表述为“乱石封堵无法通行，已启动安全轨迹折返提示”。

---

## 二、空间拓扑、迷途支岔几何与坡度契约（`src/game/aotai-map.ts`）

### 2.1 第四章主脊与迷途支岔精确坐标表（`ELEVATION_BASE_M = 2800`, `ELEVATION_SCALE = 38`）

| 坐标位置 | 关键点 / 地标 | 目标海拔 | 世界 Y (`(e-2800)/38`) | 弦坡角度 | 可走半宽 `halfWidth` | 地形平整垫 / 交互触发 |
| :--- | :--- | ---: | ---: | ---: | ---: | :--- |
| `z = -425` | 第四章入口（衔接水窝子北出谷） | `3255m` | `+11.97m` | `+10.1°` | `8.8m` | 林木渐退为裸露花岗岩 |
| `z = -426` | **第四章直达出生点** | `~3262m` | `+12.16m` | `+10.5°` | `8.7m` | 预设 `yaw` 正对飞机梁垭口，初期薄雾 `fog` |
| `z = -455` | 飞机梁垭口（`FEIJILIANG_POS`） | `3481m` | `+17.92m` | `+11.2°` | `7.2m` | 科考玛尼石台；检视触发半径 `<= 6.5m` |
| `z = -474` | 迷途支岔入口（`MIST_FORK_POS`） | `~3507m` | `+18.61m` | `+2.1°` | 支岔口 | 左侧斜插误导冰板布条，GPS 警示右转 |
| `z = -476` | 九重石海前缘 | `3508m` | `+18.63m` | `+1.9°` | `10.5m` | 冰壳松石高密度区起点 |
| `z = -484, x = cx - 24` | 迷途死胡同终点（`DEAD_END_MIST_POS`） | `3542m` | `+19.53m` | `+2.0°` | `3.1m` 宽 | 巨石堆封堵，触发 `inDeadEnd` 与 `ch4_deadend_trap` |
| `z = -488, x = cx + 4.5` | 石海避风营地（`STONE_SEA_CAMP_POS`） | `3518m` | `+18.89m` | `+1.2°` | `11.0m` | 干砌避风石阵环，营地 `radiusM: 8.8`，检视 `<= 7.2m` |
| `z = -505` | 万仙阵入口（第四章终点） | `3540m` | `+19.47m` | `+2.0°` | `8.6m` | `z <= -502` 触发 `ch4_stone_sea_complete` |

### 2.2 子区参数核验（现有 `AOTAI_ZONES` 无需改动区间）

| `id` | `chapterIndex` | Z 区间 | 海拔区间 | `crosswindFactor` | `shelterFactor` | `screeFactor` | `treeFactor` | `snowBase` |
| :--- | :---: | :---: | :---: | ---: | ---: | ---: | ---: | ---: |
| `stone_sea` | `4` | `-425 .. -505` | `3320–3540m` | `0.74` | `0.24` | **`0.98`** | **`0.00`** | `0.40` |

### 2.3 新增导出常量与 `nearbyInteractableId` 扩展

1. 在 `src/game/aotai-map.ts` 新增导出：
   - `export const MIST_FORK_POS: Vec3 = makePos(MIST_START_X, MIST_START_Z)`（`z = -474`）
2. `resolveTrekCollision` 中 `nearbyInteractableId` 扩展至 8 处（优先顺序）：
   - 前序 6 处（`ban_sign_2560`、`nav_tower_plaque`、`yaowang_wall_shrine`、`maijie_warning_post`、`shuowozi_spring`、`baiyun_exit_sign`）
   - **`feijiliang_memorial`**（距 `FEIJILIANG_POS <= 6.5m`）
   - **`stone_sea_ring`**（距 `STONE_SEA_CAMP_POS <= 7.2m`）
3. `isNearExcludedArea`（在 `aotai-three.ts`）：核查并保护 `STONE_SEA_CAMP_POS` 石圈内部净空（半径 `3.8m` 内禁刷随机巨石，确保玩家扎帐不穿模！）。

---

## 三、3D 美术、Blender 5.2.1 增量建模与石海氛围强化

### 3.1 WebGL1 硬约束与接触阴影池核查

- **地形着色器**：严格保持 **7 个 `sampler2D`** 不变；
- **接触阴影池扩容**：当前 `MAX_CONTACT_SHADOWS = 1024`，预计本章新增约 `16` 个接触阴影（石台 ×1、石阵环分段 ×4、冰板 ×8、封堵巨石强化 ×3），建议将 `MAX_CONTACT_SHADOWS` 安全上调至 **`1120`**（仅增加 `~6 KB` 内存，仍为单次 `1 Draw Call`）；
- **GLB 总体积预算**：预计叠加第三章后总包体 `~820–920 KB`（控制严格 **`< 950 KB`**，无 Draco/KTX2 压缩扩展）。

### 3.2 第四章新增 Blender 5.2.1 模型明细（`build_aotai_assets.py`）

| 模型名 | 预算面数 | 包围盒目标（Blender XYZ） | 结构部件与材质绑定 |
| :--- | :---: | :---: | :--- |
| `Landmark_Feijiliang_Cairn` | `320 tris` | `2.6 × 2.6 × 2.9m` | 三级宽底花岗岩玛尼石台（`Mat_GraniteRuin`）+ 抗风斜撑镀锌方位标杆（`Mat_RustedSteel`）+ 顶部橙色方位箭头片（`Mat_BeaconOrange`） |
| `Landmark_StoneSea_ShelterRing` | `440 tris` | `6.8 × 6.8 × 1.15m` | 经典 C 型半封闭干砌花岗岩避风石墙（`Mat_GraniteRuin`，朝东南留 `2.4m` 入口通道，内直径 `4.4m` 可完美容纳玩家 `Prop_StormTent` 四季帐！） |
| `Prop_IceSlab_Hazard` | `220 tris` | `2.2 × 1.8 × 0.35m` | 微倾斜花岗岩板（`Mat_GraniteRuin`）+ 顶面低粗糙度冰釉覆盖片（`roughness = 0.14`, 冷冰蓝灰顶点色）+ 角落褪色旧布条标（`Mat_BeaconOrange` 降饱和） |

### 3.3 第四章 3D 摆放坐标、雾感与接触阴影表

| 实例 | 摆放坐标 | 旋转 / 说明 | 接触阴影尺寸 |
| :--- | :--- | :--- | :--- |
| `Landmark_Feijiliang_Cairn` | `FEIJILIANG_POS`（`z = -455`）旁 `cx + 2.8` | `ry = 0.35`（迎面可辨） | `3.2 × 3.2m` |
| `Landmark_StoneSea_ShelterRing` | `STONE_SEA_CAMP_POS`（`z = -488, cx + 4.5`） | `ry = -0.7`（开口朝向南偏西主脊） | 4 点环布 `2.8 × 2.8m`（防中心压暗过度） |
| `Prop_IceSlab_Hazard`（8 处） | `z = [-442, -460, -468, -474(支岔口左侧!), -479, -492, -498]` + `mist_deadend` 入口 | 微偏随机 `ry`，清晰提示“覆冰松石 & 左侧误导布条” | `2.3 × 1.9m` |
| 石海贴地雾氛围调优 | `zoneId === 'stone_sea'` 时 | `fogDensityWorld` 基础值上浮 `+0.0014`，塑造冷硬冰川压迫感而不糊远峰 | — |

---

## 四、核心生存机制落地与全量事件数值表

### 4.1 第四章直达初始化（`src/game/trek-engine.ts`）

- 扩展参数签名：`createTrekSession(loadout, starterBonus?, startChapter: 1 | 2 | 3 | 4 = 1)`
- 当 `startChapter === 4` 时：
  - `pos`: `z = -426`, `x = sampleRidgeCenterX(-426)`，`yaw` 对准 `z = -455` 飞机梁方向，`pitch = 0.12`；
  - `day = 4`, `hourOfDay = 8.25`（高海拔冷晨），`weather = 'fog'`（自带白毛风薄雾考验导航！）；
  - `elevationM = 3262`, `coreTempC = 36.5`, `innerMoisturePct = 24`, `stamina = 84`, `hydration = 76`, `visibility = 72`；
  - **防误弹预置**：`triggeredEventIds` 预填第 1–3 章所有一次性事件 ID，`completedChapters: [1, 2, 3]`；
  - 初始日志：`D4 08:15 告别水窝子林线，踏入零植被的飞机梁与九重石海！白毛风薄雾已起，盯紧冰爪与离线轨迹。`

### 4.2 双重硬核生存机制（`src/game/trek-engine.ts`）

1. **冰壳松石打滑强化**：
   - 当 `zoneId === 'stone_sea' && (state.snowCover >= 0.30 || state.slopeDeg >= 10)` 且正在移动时：
     - 装备十齿冰爪（`crampons`）：**100% 免疫打滑**且陡坡体耗 `-25%`；
     - 未装备冰爪：打滑触发概率提高至原基础的 **`1.6×`**（若持碳纤双杖 `poles`，则乘 **`0.5`** 折半），单次打滑消耗体力 **`-5%`**、触发 `cameraShake = 0.42` 与轻震动，并写入日志：`冰壳花岗岩打滑！携带十齿冰爪可彻底免疫。`
2. **迷途支岔 GPS 主动纠偏**：
   - 当距离 `MIST_FORK_POS` `<= 10m` 且 `!state.inDeadEnd` 时：
     - 携带 `gps`：在 `gpsGuide` 实时播报 `前方左侧为闭塞支岔，主脊偏右沿玛尼堆直行`；
     - 未携 `gps` 且处于 `fog`/`blizzard`：隐去方位提示，增大探索紧张感。
   - 新增只读状态 `nearMistForkWarn: boolean` 与 `iceHazardActive: boolean`（供 HUD 提示）。

### 4.3 第四章全量可交互地标与事件数值表（`src/game/aotai-data.ts`）

- 新增 `CH4_INTERACTABLE_EVENTS` 并并入 `INTERACTABLE_EVENTS`；
- 与既有 `stone_sea_rock`、`snow_mist_branch` 错开 Z 区间或设较高优先级，确保体验递进不撞车。

| ID | 类型 / 触发条件 | 选项（标签 / 装备需求） | 精确数值联动 |
| :--- | :--- | :--- | :--- |
| `feijiliang_memorial` | 可交互（距石台 `<= 6.5m`）<br>配图：`panoCh4StoneSea` | ① 记录冰川石海坡度与风速数据<br>② 顺便核查冰爪与登山杖扣具 | ① `triggerWeatherForecast: true`, `visibility +8`, `stamina +4`<br>② `setPaceMode: 1`, `moisture -3` |
| `stone_sea_ring` | 可交互（距避风石环 `<= 7.2m`）<br>配图：`panoCh4StoneSea` | ① 在干砌石环内搭四季帐避风休整<br>② 仅短暂避风喝口热水继续 | ① `triggerCampModal: true`（营帐精准落于石圈中央）<br>② `coreTemp +0.2`, `stamina +5` |
| `ch4_feijiliang_ascent` | 主线（`z: -432 .. -458`, `prio: 92`）<br>配图：`panoCh4StoneSea` | ① 踩稳十齿冰爪稳步攀上垭口（需 `crampons`）<br>② 碳纤双杖三点支撑缓升（需 `poles`）<br>③ 重装快步强冲碎石陡坡 | ① `stamina -4`, `moisture +4`, `animKind: 'poles'`<br>② `stamina -7`, `moisture +8`, `animKind: 'poles'`<br>③ `stamina -16`, `hydration -10`, `moisture +18` |
| `ch4_deadend_trap` | 支岔（`inDeadEnd === true`, `prio: 98`）<br>配图：`panoCh2Nav` | ① 用离线轨迹仪锁定最近主脊玛尼堆（需 `gps`）<br>② 俯身找回脚印沿原路折返 | ① `visibility +14`, `stamina -4`, `animKind: 'gps'`<br>② `stamina -12`, `coreTemp -0.4`, `advanceHours: 0.25` |
| `ch4_stone_sea_complete` | 里程碑（`maxZ <= -502`, `prio: 95`）<br>配图：`panoCh4StoneSea` | ① 整备防寒迎战第五章大爷海雪坡<br>② 切回 1x 保存体能准备冲顶 | ① `chapterMilestone: 4`, `wearDown: true`, `stamina +6`<br>② `chapterMilestone: 4`, `setPaceMode: 1`, `hydration +6` |

---

## 五、UI / HUD / 小地图适配

### 5.1 整备页四章直达：2×2 紧凑网格胶囊（`src/pages/index/index.tsx`）

避免 4 枚胶囊挤在一行溢出，改用 `grid-cols-2 gap-1.5`（或两行 `flex-row`）：
- 第 1 行：`第1章 · 塘口密林 1800m` | `第2章 · 导航架与麦秸岭 3250m`
- 第 2 行：`第3章 · 水窝子营地 3100m` | `第4章 · 飞机梁与九重石海 3260m`
- 顶部副标随选中章节动态刷新（第 4 章显示 `九重石海 · 3262m 起攀`）。

### 5.2 徒步态 HUD 与 `AlpineGpsMap.tsx` 适配

- **冰壳防滑状态胶囊**：`zoneId === 'stone_sea'` 时在增益区动态显示 `冰爪免疫`（翡翠绿）或 `无冰爪·易滑`（琥珀红预警）。
- **支岔防误导浮标**：`hud.nearMistForkWarn === true` 且携带 `gps` 时弹出 `前方左岔为死胡同 · 右转沿主脊`；
- **泛化检视浮标 `labelMap`**：新增 `feijiliang_memorial: '检视 · 3481m 飞机梁石台'`、`stone_sea_ring: '检视 · 石海避风石阵环'`。
- **`AlpineGpsMap.tsx`**：在 `mist_deadend` 终点叠加鲜明红叉与短标 `死胡同`（仅在玩家携 `gps` 或已探索后显露，保持真实迷雾探索感）。

### 5.3 `DESIGN.md` 同步

- 记录第四章新增 3 组石海地标道具、冰壳防滑规则与 2×2 四章直达切换，严守零原始 CDN URL。

---

## 六、分步实施顺序与验收清单

### 6.1 改动文件清单与 5 个原子步骤

1. **步骤 1 · 地图常量与净空保护**：修改 `src/game/aotai-map.ts`（新增 `MIST_FORK_POS`、扩展 `nearbyInteractableId` 至 8 地标）。
2. **步骤 2 · Blender 5.2.1 建模与上传**：编辑 `build_aotai_assets.py` 新增 `Landmark_Feijiliang_Cairn`、`Landmark_StoneSea_ShelterRing`、`Prop_IceSlab_Hazard` → 导出未压缩 `aotai_landmarks.glb`（核验 `< 950 KB`）→ 目视查看预览图确认 C 型石圈内净空充足 → 串行 `transfer-file` 上传并更新 `src/assets/manifest.ts`。
3. **步骤 3 · 3D 摆放与石海雾感调优**：修改 `src/lib/aotai-three.ts`（`MAX_CONTACT_SHADOWS = 1120`、`STONE_SEA_CAMP_POS` 石圈内禁刷乱石、摆放 3 组新地标与 8 处冰板及接触阴影、微抬石海雾密度）。
4. **步骤 4 · 冰壳机制、四章直达与事件数据**：修改 `src/game/aotai-data.ts` 与 `src/game/trek-engine.ts`（新增 `CH4_INTERACTABLE_EVENTS`、3 个第四章事件、`1.6×` 冰壳打滑倍率、`nearMistForkWarn` / `iceHazardActive`、`startChapter: 1 | 2 | 3 | 4` 与防误弹预填）。
5. **步骤 5 · 2×2 整备网格、HUD 与小地图红叉**：修改 `src/pages/index/index.tsx`、`src/components/AlpineGpsMap.tsx`、`DESIGN.md`，清理 `.tmp/`。

### 6.2 验收命令与沙箱浏览器检查项

```bash
cd /Users/quanxingxiao/workspace/cineforge/douyin-cards/aotai-ridge-trek
interest-card-cli upgrade --check --json
interest-card-cli transfer-file .tmp/aotai_landmarks.glb --json
interest-card-cli push --message "第四章全量实现：飞机梁、九重石海与迷途死胡同支岔" --caller-agent=antigravity --json
interest-card-cli verify --full --json
interest-card-cli preview --json
```

**沙箱浏览器专项验收清单（Console 0 Error）**：
- [ ] **整备页 2×2 四章直达网格**：390px 窄屏四枚胶囊整齐对称无文字截断。
- [ ] **第 4 章直达开局（`z = -426`, `D4 08:15` 薄雾）**：无误弹第 1–3 章事件弹窗；零植被巨石荒原 + 贴地冷雾压迫感清晰，远景雪峰若隐若现。
- [ ] **飞机梁石台 & 石海避风石阵环**：地标落地稳固、C 型石圈内部干净无穿模石头，点击「在石环内搭四季帐」帐篷精准落位。
- [ ] **冰壳松石与无冰爪提示**：HUD 明确区分 `冰爪免疫` vs `无冰爪·易滑`。
- [ ] **迷途死胡同支岔**：`z = -474` 左侧冰板与褪色布条引导辨向清楚，携带 GPS 时弹出右转预警并正确在小地图显示红叉 `死胡同`。
