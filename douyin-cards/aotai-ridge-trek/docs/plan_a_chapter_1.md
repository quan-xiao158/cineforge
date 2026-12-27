# 穿越鳌太线 · 方案 A 第一章全量详细实施计划

> **范围**：第一章（D1：塘口村登山口 `1800m` → 盆景园营地 `3250m`），同步固化全 6 章共享的坐标高程基准与三块 Z 轴地形分块契约（后续第二至第六章直接沿用，无需返工）。
> **当前状态**：仅落盘实施计划文档，**尚未修改任何游戏源码、未上传新素材、未改动 `scripts/` 或 `server/scripts/` 受保护脚本**。待你确认本计划后再进入代码实施与沙箱验收。
> **关联工程**：[aotai-ridge-trek](file:///Users/quanxingxiao/workspace/cineforge/douyin-cards/aotai-ridge-trek/)（项目 ID：`card_7723635446420622120_ext`）

---

## 一、章节定位与设计目标（D1：塘口村 → 盆景园）

### 1.1 复用已定稿视觉素材

全部素材来自原会话 `c68ab1f1-c495-4e8c-9777-e0cab8aa8f66` 生成并完成无缝化/法线/中文排版处理的定稿目录：
`/Users/quanxingxiao/.gemini/antigravity/brain/c68ab1f1-c495-4e8c-9777-e0cab8aa8f66/scratch/aotai_plan_a/final/`

| 文件名 | 规格与实测体积 | 第一章用途 |
| :--- | :--- | :--- |
| `scene-ch1-tangkou.jpg` | `960×540` JPEG（`166 KB`） | D1 章节过渡 / 2560m 禁穿牌检视卡 / 通关「鳌太地理科考相册」剧照 |
| `tex-mud-forest-diff-1k.jpg` | `1024×1024` POT JPEG（`243 KB`） | 塘口村 / 暴涨山涧 / 火烧坡湿泥松针漫反射贴图（`uMudDiff`） |
| `tex-mud-forest-norm-1k.jpg` | `1024×1024` POT JPEG（`244 KB`） | 低海拔湿泥松针 Sobel 法线贴图（上传前可轻压至 `≤ 240 KB`，或与 `uDetailNorm` 复用） |
| `tex-weathered-wood-diff-1k.jpg` | `1024×1024` POT JPEG（`249 KB`） | 塘口木栈栏杆、2900 营地木桩、原木独木桥风化木纹漫反射 |
| `tex-weathered-wood-norm-1k.jpg` | `1024×1024` POT JPEG（`228 KB`） | 风化原木干裂法线贴图（绑定 Blender `Landmark_TangkouGate` / `Landmark_Camp2900_Sign` / `Prop_StreamBridge_Log`） |
| `tex-sign-ban.jpg` | `512×512` POT JPEG（`55 KB`） | 2560m 禁穿警示牌真实中文排版板面（`STHeiti Medium`：`严禁非法穿越 / 太白山国家级自然保护区核心区 / 塘口线 · 海拔 2560M · 违者依法追责`） |

### 1.2 叙事与关卡体验弧线

第一章定位为无岔路的连续极限爬升“下马威”与核心生存机制教学段：

1. **塘口村登山口（`1800m`）**：从湿冷阴郁的暗针叶林与湿泥石阶出发，眼前可见风化入山木栏杆与溪涧水声意象，确立重装入山氛围。
2. **暴涨山涧涉水（`2120m`）**：遇林间冰冷浅滩与原木独木桥，首次给出「防湿 vs 疾行」抉择（登山杖探水 / 硬涉 / 莽撞冲水）。
3. **2560m 禁穿警示牌垭口（`2560m`）**：全线最具讽刺对比与现实敬畏感的叙事锚点。近距离触发非阻塞式「检视地标」按钮，展示真实禁穿文字与 `scene-ch1-tangkou.jpg` 实景剧照，提供「敬畏折返（`wise_retreat` 演练复盘）」或「继续安全演练模拟」二选一。
4. **火烧坡长坡闷汗（`2560m → 2900m`）**：连续泥泞碎石长坡，首次实装教学 **「穿羽绒服 / `2x–3x` 疾行 → 闷汗涨内层湿度 → 导热失温倍率飙升」** 的三维动态失温核心逻辑。
5. **2900 营地（`2900m`）**：林线内高遮蔽度（`0.80`）且带山涧活水的新正式营地，引导玩家初次体验「脱羽绒排湿 / 滤芯取水 / 炉头烤干 / 视天气扎帐」节奏。
6. **翻越林线垭口豁然开朗（`3120m`）**：两侧高密针叶/落叶松林收束后于 `z = -128..-132` 突然放开，视野首次穿透林冠，秦岭云海与远方鳌山大梁扑面而来。
7. **抵达盆景园营地（`3250m`）**：进入形态苍劲的金黄太白红杉盆景林，弹出 D1 里程碑明信片卡片（汇总耗时、最大内层湿度、剩余补给），提示是否扎营休整并无缝衔接第二章（D2：盆景园 → 鳌山导航架 → 水窝子）。

### 1.3 抖音兴趣卡 / 个人页作品合规口径

- 强烈保留 2560m 禁穿警示牌作为现实敬畏锚点；
- 文案统一延续 [aotai-data.ts](file:///Users/quanxingxiao/workspace/cineforge/douyin-cards/aotai-ridge-trek/src/game/aotai-data.ts#L269-L270) `RESERVE_COMPLIANCE_NOTICE` 的专业演练口径：**“秦岭第四纪冰川地貌科考与高海拔防失温安全演练”**；
- 第一章内禁止出现诱导非法穿越、伤亡细节描写、坠崖或“反常脱衣”等高审风险词；湿冷失温教学统一表述为“内层衣物渗湿会导致核心体温加速下滑，请及时控速排汗或避风复温”。

---

## 二、全局坐标基准与第一章空间拓扑（`src/game/aotai-map.ts`）

### 2.1 全 6 章统一高程公式与三块 Z 轴分块契约

为避免第二至第六章扩展时推翻重算，本章一次性确立全局走廊参数：

- **高程换算公式（全 6 章共享）**：
  - `ELEVATION_BASE_M = 2800`
  - `ELEVATION_SCALE = 28`（即真实海拔每 `28m` = 世界坐标 `Y` 轴 `1m`）
  - 对应锚点世界高度：
    - `1800m`（塘口村起点）→ `Y = -35.71m`
    - `2560m`（禁穿警示牌）→ `Y = -8.57m`
    - `2900m`（2900 营地）→ `Y = +3.57m`
    - `3250m`（盆景园营地）→ `Y = +16.07m`
    - `3771.2m`（拔仙台顶峰，D6 参考）→ `Y = +34.69m`
- **全局走廊范围**：`z: +24 .. -774`（全长 `798m`，较现有 `420m` 走廊扩展约 `1.9×`，按 `1x` 步速走完约 `4.5–5.5 min`、`2x/3x` 约 `1.5–2.5 min`）。
- **三块 Z 轴无缝地形分块（严格规避 WebGL1 `Uint16` 索引上限）**：
  - 每块网格细分：`112 × 220` 格 = `(112 + 1) × (220 + 1) = 24,973` 顶点（远低于 WebGL1 `Uint16Array` 上限 `65,535`）、`49,280` 三角面；
  - 共享边界行（共用同一 `sampleTerrainHeight(x, z)`、`sampleTerrainNormal(x, z)` 与 `sampleRidgeCenterX(z)` 精确采样函数），实现零裂缝拼接：
    - **Chunk 1（本章落地）**：`z: +24 .. -242`（跨度 `266m`，涵盖完整 D1 + D2 主体）
    - **Chunk 2（后续章节预留）**：`z: -242 .. -508`（跨度 `266m`，涵盖 D3 + D4）
    - **Chunk 3（后续章节预留）**：`z: -508 .. -774`（跨度 `266m`，涵盖 D5 + D6）
- **现有接口兼容**：保留 [aotai-map.ts](file:///Users/quanxingxiao/workspace/cineforge/douyin-cards/aotai-ridge-trek/src/game/aotai-map.ts) 的 `elevationToHeightY`、`heightYToElevationM`、`sampleRidgeCenterX`、`sampleWalkableHalfWidth`、`sampleTerrainHeight`、`sampleTerrainNormal`、`resolveTrekCollision`、`sampleExploredKeys`、`buildElevationProfileSamples` 等全部导出签名；新增 `chapterIndex: 1 | 2 | 3 | 4 | 5 | 6` 到 `AotaiZoneDef` 与 `AotaiLandmarkDef`。

### 2.2 第一章 Z 轴精确关键点表（`z: 0 → -150`，全长 `150m`）

按当前 `BASE_WALK_SPEED_MPS = 2.45 m/s` 与 `PACE_SPEED_MULT = { 1: 1.0, 2: 1.95, 3: 2.95 }` 估算：第一章 `1x` 约 `61s`、`2x` 约 `31s`、`3x` 约 `21s`。

| Z 坐标 | 关键点 / 地标 | 目标海拔 | 世界 Y (`(e-2800)/28`) | 可走半宽 `halfWidth` | 地形平整垫 `FLAT_PAD` | 核心体验 / 触发 |
| ---: | :--- | ---: | ---: | ---: | :--- | :--- |
| `0` | 塘口村登山口（起点） | `1800m` | `-35.71m` | `10.5m` | `innerR: 4.5, outerR: 11` | 玩家出生点；`Landmark_TangkouGate`；泥泞暗针叶林起点 |
| `-24` | 暴涨山涧涉水浅滩 | `2120m` | `-24.29m` | `8.5m` | — | 低洼溪床浅水反光带 + `Prop_StreamBridge_Log`；触发 `ch1_swollen_stream` |
| `-48` | 2560m 禁穿警示牌垭口 | `2560m` | `-8.57m` | `7.8m` | `innerR: 3.0, outerR: 7.5` | `Landmark_BanSign_2560`；靠近触发 `interact_ban_sign_2560` |
| `-84` | 火烧坡核心陡坡（中段） | `2760m` | `-1.43m` | `6.2m` | — | 湿泥碎石连续陡坡，触发 `ch1_huoshaopo_sweat` 闷汗教学 |
| `-108` | 2900 营地 | `2900m` | `+3.57m` | `9.5m` | `innerR: 5.0, outerR: 10.5` | 新正式营地 `camp_2900`（`shelterFactor = 0.80`，`hasWater = true`）+ `Landmark_Camp2900_Sign` |
| `-132` | 林线垭口豁然开朗观景点 | `3120m` | `+11.43m` | `9.8m` | — | 过 `z = -128` 树距骤放，远景秦岭云海与鳌山大梁首次完整入画 |
| `-150` | 盆景园营地（第一章终点） | `3250m` | `+16.07m` | `12.2m` | `innerR: 5.5, outerR: 12.0` | 苍劲太白红杉盆景林 + 正式营地 `bonsai_camp`；触发 `ch1_bonsai_overlook`，衔接第二章 |

> [!NOTE]
> **坡度核验与实施微调备注（实算数学核查）**：按严格线性弦长计算，`ELEVATION_BASE_M = 2800`、`ELEVATION_SCALE = 28` 下，`z: 0 → -24`（`ΔY = 11.43m`）弦坡为 `25.5°`（`normal.y = 0.903`），`z: -24 → -48`（`ΔY = 15.71m`）弦坡为 `33.2°`（`normal.y = 0.837`），而 `z: -48 → -108`（`ΔY = 12.14m`）弦坡为 `11.4°`（`normal.y = 0.980`）。实施时须保证火烧坡与林道可走段坡度落在 **`20°–23.5°`（`normal.y ≥ 0.91`）**，避免陡坡误触发悬崖贴图或弃树，可二选一校准：① 保留上表世界 Z 与 `ELEVATION_SCALE = 28`，把 `z = 0..-48` 处 `elevationToHeightY` 局部按 `smoothstep` 压缓并用海拔显示插值曲线映射真实 `1800m → 2560m`；② 适度拉大 `z = 0..-48` 水平间距或调大 `ELEVATION_SCALE` 至 `40–44`（同时对应放大 Chunk 1 跨度并重验 `normal.y`）。具体选择在开工前确认或与 Chunk 1 高度采样单元测试一并锁定。

### 2.3 第一章 `AOTAI_ZONES` 精细子区参数

将第一章从原有单一 `bonsai_forest` 拆分为 2 个精细子区（后续 D2 从 `z = -158` 衔接）：

| `id` | `chapterIndex` | Z 区间 | 海拔区间 | `crosswindFactor` | `shelterFactor` | `screeFactor` | `treeFactor` | `snowBase` | 低海拔湿泥特征（Shader 控制） |
| :--- | :---: | :---: | :---: | ---: | ---: | ---: | ---: | ---: | :--- |
| `tangkou_forest` | `1` | `24 .. -108` | `1800–2900m` | `0.18` | `0.82` | `0.18` | `1.00` | `0.02` | `elevM < 2950` 全量平滑混入 `uMudDiff`（湿泥松针） |
| `bonsai_garden` | `1` | `-108 .. -158` | `2900–3280m` | `0.30` | `0.66` | `0.16` | `0.82` | `0.10` | `2950m` 以上过渡为金黄草甸 `uMeadowDiff` + 花岗岩 |

- `tangkou_forest` 环境日志示例：
  - `湿泥松针散发着深秋腐殖土气息，林冠尚能替你挡住高空横风。`
  - `连续拔升极易在硬壳与羽绒内闷汗，留意「内层湿度」指标及时控速。`
  - `前方山口出现红白警示牌，现实中保护区核心区严禁非法穿越。`
- `bonsai_garden` 环境日志示例：
  - `翻过林线垭口视野骤然炸开，秦岭云海与鳌山大梁首次完整显现！`
  - `苍劲扭曲的太白红杉染透琥珀金黄，2900 至 3250 米是最宝贵的适应缓冲带。`
  - `前方即是盆景园营地，建议核查内层湿度与保暖层再踏入无遮蔽主脊。`

### 2.4 第一章新增营地与地标注册

- 新增 `AOTAI_CAMPS` 项：
  - `camp_2900`（`name: '2900 林线营地'`, `shortName: '2900营地'`, `z = -108`, `radiusM: 9.0`, `shelterFactor: 0.80`, `hasWater: true`, `elevationM: 2900`）
  - `bonsai_camp`（`name: '盆景园营地'`, `shortName: '盆景园'`, `z = -150`, `radiusM: 11.0`, `shelterFactor: 0.72`, `hasWater: false`, `elevationM: 3250`）
- 新增 `AOTAI_LANDMARKS` 项：
  - `tangkou_gate`（`1800m`, `kind: 'start'`）
  - `swollen_stream`（`2120m`, `kind: 'landmark'`）
  - `ban_sign_2560`（`2560m`, `kind: 'danger'`）
  - `huoshaopo`（`2760m`, `kind: 'landmark'`）
  - `camp_2900`（`2900m`, `kind: 'camp'`）
  - `timberline_overlook`（`3120m`, `kind: 'landmark'`）
  - `bonsai_camp`（`3250m`, `kind: 'camp'`）
- 调整 `AOTAI_CAIRNS`：在 `z = -8 .. -150` 每隔 `12m` 沿主脊两侧交错布置低矮木桩/石堆路标；2560m 警示牌与火烧坡转弯处设为 `isWarning: true`。

---

## 三、3D 美术、Blender 5.2.1 建模与 WebGL1 着色器方案

### 3.1 WebGL1 地形着色器纹理单元硬红线（`<= 7 sampler2D`）

现状 [aotai-three.ts](file:///Users/quanxingxiao/workspace/cineforge/douyin-cards/aotai-ridge-trek/src/lib/aotai-three.ts#L758-L807) 单块地形已占用 7 个 `sampler2D`（`uShadowMap`、`uMeadowDiff`、`uGraniteDiff`、`uGraniteNorm`、`uCliffDiff`、`uCliffNorm`、`uSnowDiff`）。为加入第一章低海拔湿泥松针贴图且**严守 WebGL1 `MAX_TEXTURE_IMAGE_UNITS = 8` 红线**，将 Chunk 1 地形材质重新编排为 **精确 7 个 `sampler2D`**：

1. `uShadowMap`（离线烘焙山脊自阴影 + 山谷 AO）
2. `uMudDiff`（新增：`tex-mud-forest-diff-1k`，湿泥松针漫反射）
3. `uMeadowDiff`（现有：`texMeadowDiff`，金黄高山草甸）
4. `uGraniteDiff`（现有：`texGraniteDiff`，第四纪花岗岩碎石）
5. `uCliffDiff`（现有：`texCliffDiff`，陡坡片麻岩）
6. `uSnowDiff`（现有：`texSnowDiff`，高海拔覆雪）
7. `uDetailNorm`（复用槽位：Chunk 1 中绑定 `tex-mud-forest-norm-1k` 或随分块/权重混合共用单一细节法线，消除额外 `uCliffNorm`/`uGraniteNorm` 双槽占用）

混合权重逻辑：
- `float mudElevW = 1.0 - smoothstep(2860.0, 2990.0, elevM);`
- `vec3 lowGround = mix(dMeadow, dMud, mudElevW * (1.0 - slopeW * 0.85));`
- `2950m` 以下以湿泥松针为主、步道中心压实偏深褐湿土色；`2950m` 以上平滑过渡至原有金黄草甸、花岗岩与初冬覆雪层。
- **阴影烘焙同步更新**：`bakeRidgeShadowMap` 改为按 Chunk 范围逐块烘焙（Chunk 1 对应 `z: +24 .. -242`，分辨率 `192 × 320`），避免全 798m 走廊挤在一张小图里丧失细节。

### 3.2 第一章新增 Blender 5.2.1 精细模型（`build_aotai_assets.py`）

输出规范：无压缩 `.glb`（禁止 Draco / KTX2 / meshopt）、Y-up、底部中心锚定 `y = 0`、导出 `COLOR_0` 顶点色分层、独立贴图槽名称匹配 `aotai-three.ts` 材质绑定池 `applyTexturesToMaterial`。

| 模型名称 | 预算三角面 | 结构与贴图绑定 | 放置位置 / 旋转 |
| :--- | :---: | :--- | :--- |
| `Landmark_BanSign_2560` | `380–520 tris` | 混凝土石基 + 双镀锌圆管立柱 + 斜向风化撑杆 + 背面加强肋 + **正面独立 [0,1] UV 板面**（绑定 `tex-sign-ban.jpg` `512×512` 真实中文警示牌，材质名 `BanSignPlate`） | `z = -48` 步道右侧 `x = cx + 2.4`，微斜朝向南侧上山来向（确保玩家迎面正读汉字） |
| `Landmark_TangkouGate` | `550–700 tris` | 塘口入山石阶边双排原木护栏 + 风化横木门柱 + 路线警示木牌（绑定 `tex-weathered-wood`，材质名 `WeatheredWood`） | `z = -3.2` 跨路两侧（净宽 `>= 3.8m`，严禁挡路碰撞） |
| `Prop_StreamBridge_Log` | `260–340 tris` | 2 根绑扎湿滑原木独木桥 + 两侧嵌泥踏脚花岗岩簇（绑定 `tex-weathered-wood` + `Granite`） | `z = -24` 暴涨山涧浅滩，配合 `1 Draw Call` 半透明低成本反光溪流着色平面（宽度覆盖步道并延伸至两侧林荫） |
| `Landmark_Camp2900_Sign` | `220–300 tris` | 风化营地木桩指示牌 + 围石火塘遗迹 + 前人遗留防潮绳桩（绑定 `tex-weathered-wood` + `Granite`） | `z = -108` 2900 营地北侧平地边缘（`x = cx + 3.2`） |

> 导出校验：合并打包至更新后的 `aotai_landmarks.glb`（控制新增总体积 `<= 250 KB`，合计保持 `< 750 KB`），并在 Blender 无界面脚本中输出 4×3 预览网格图用子代理隔离核验中文正反面/UV 方向/无破面。

### 3.3 植被与石块实例化散布调优（营造“密林 → 豁然开朗”）

复用现有 `Larch_Golden_A`、`Larch_Frost_B`、`Alpine_Shrub`、`Rock_Granite_A/B`（零新增 GLB 包体）：
- **塘口至火烧坡密林区（`z: +16 .. -128`）**：高密度散布落叶松与灌木（增加约 `90` 株近景/中景树实例），但严格保留 `samplePathDist(x, z) >= 3.4m` 清晰通行廊道与起点/营地/警示牌视线锥（`isNearExcludedArea` 新增 `tangkou_gate`、`ban_sign_2560`、`camp_2900`）。
- **林线垭口豁然开朗转折（`z: -128 .. -158`）**：骤然放宽树距至 `minX = 7.5m` 并降低树高缩放，使玩家冲出 `z = -128` 时一秒打开秦岭远景云海、双层远山剪影与后续鳌山主脊轮廓。
- **反光溪流平面（`z = -24`）**：参考现有大爷海 `lakeMat` 的简版菲涅尔波纹 Shader（`1 Draw Call`，零额外贴图），沿横穿步道的低洼槽位放置 `26m × 5.2m` 流动浅水带，并在 `resolveTrekCollision` 中标记 `inStreamZone` 供湿度引擎判定。

### 3.4 素材上传与 `src/assets/manifest.ts` 清单更新

按照 `douyin-interest-card-cli` 串行转存规则（每 60s 不超 48 次，相邻开始间隔 `>= 1.25s`，严禁并发）：
1. 先将第一章定稿文件复制到 `.tmp/`（`tex-mud-forest-norm-1k.jpg` 可先轻压至 `≤ 240 KB`）；
2. 逐个串行执行 `interest-card-cli transfer-file .tmp/<file> --json`，记录本地路径、哈希与返回 `data.url`，用完清理 `.tmp/`；
3. 在 [manifest.ts](file:///Users/quanxingxiao/workspace/cineforge/douyin-cards/aotai-ridge-trek/src/assets/manifest.ts) 新增以下键（旧键全部保留）：
   - `sceneCh1Tangkou`
   - `texMudForestDiff`
   - `texMudForestNorm`
   - `texWeatheredWoodDiff`
   - `texWeatheredWoodNorm`
   - `texSignBan`
   - 更新 `glbLandmarks` URL（覆盖含第一章 4 个新模型的新包）。

---

## 四、核心生存机制落地（第一章首装，全 6 章复用）

### 4.1 「湿度 × 风速 × 温度」三维动态失温引擎（`src/game/trek-engine.ts`）

在现有 `TrekState` 中新增字段（并同步更新 `createTrekSession` 初始化）：

```ts
innerMoisturePct: number        // 0..100，内层衣物湿度，开局默认 10
maxInnerMoisturePct: number     // 记录本局最高湿度，供 D1/通关复盘
moistureRatePerSec: number      // 实时湿度变化率（%/s），供 HUD 箭头/颜色提示
chapterIndex: 1 | 2 | 3 | 4 | 5 | 6
inStreamZone: boolean           // 是否正踩入暴涨山涧浅滩
nearbyInteractableId: string | null
inspectedInteractables: string[]
unlockedAlbumIds: string[]
completedChapters: number[]
```

**湿度变化规则（`stepTrek3D` 每帧实时积分）**：

1. **上涨来源**：
   - **涉水渗湿**：`inStreamZone` 且未通过事件稳渡，按 `+4.5%/s` 上涨（单次硬冲事件可直加 `+14% ~ +22%`）；
   - **大坡度闷汗**：`slopeDeg > 14°`（火烧坡核心段）且正在移动时：
     - 穿羽绒服（`wearingDown === true`）：基础 `+1.8%/s × PACE_HEAT_MULT`（`3x` 约 `+2.7%/s`）；
     - 仅穿硬壳但开 `2x/3x` 疾行：`+0.9%/s`（`2x`）~ `+2.1%/s`（`3x`）；
   - **湿雾/暴雪外层渗湿**：`weather === 'fog' || weather === 'blizzard'` 时，无硬壳 `+1.6%/s`，有硬壳仅 `+0.25%/s`。
2. **下降途径（排湿干衣）**：
   - 晴空/微风且 `!wearingDown` 且 `paceMode === 1`（稳步或停步）：自然排汗降湿 `-0.9%/s`；
   - 营地搭好四季帐（`tentPitched`）：基础 `-1.4%/s`；
   - 执行营地 `boil_snow`（炉头煮热烘烤）：即时额外 `-30%`（配钛锅烘烤更稳至 `-45%`），并在 `lastCampMsg` 中明确播报“内层已烘烤排湿”。
3. **三维失温惩罚公式（取代原有纯二维风寒抽热）**：
   - 当 `innerMoisturePct <= 40`：`moistureHeatMult = 1.0`；
   - 当 `innerMoisturePct > 40`：
     $$\text{moistureHeatMult} = 1 + \left(\frac{\text{innerMoisturePct} - 40}{60}\right)^{1.65} \times 1.45$$
     - 实测关键档位：`40% → 1.00×`、`60% → 1.24×`、`80% → 1.74×`、`100% → 2.45×`；
   - 该倍率乘入散热计算（向负向低温偏移时生效），并当 `innerMoisturePct >= 60` 且未触发过提示时，向日志追加警告：`内层衣物严重渗湿（失温速率 ${mult.toFixed(1)}×），请脱羽绒降速排湿或进营地烘烤！`。

### 4.2 第一章专属可交互叙事物件与主线事件（`src/game/aotai-data.ts`）

> 同步扩展 `TrekEventChoice` 新增可选字段：`moistureDelta?: number`、`unlockAlbumId?: string`、`chapterMilestone?: 1`；并在 `applyEventChoice` 中按 `clamp(0, 100)` 应用。

| ID | 类型 / 触发条件 | 核心抉择与数值联动 | 叙事 / 合规设计 |
| :--- | :--- | :--- | :--- |
| `interact_ban_sign_2560` | 3D 可交互叙事物件（距 `ban_sign_2560` `≤ 5.5m` 浮现「检视地标」按钮，非强制打断） | 解锁 `album_ch1_tangkou`（`scene-ch1-tangkou.jpg`）<br>① **敬畏折返**：安全结束演练，结算 `wise_retreat`（A 级称号）<br>② **继续安全演练模拟**：记录已阅警示，恢复少量专注体力 `+5%`，继续上攀火烧坡 | 完整还原保护区核心区红白禁穿牌文字，强调“游戏仅为科考与防失温安全演练” |
| `ch1_swollen_stream` | 主线事件（进入 `z: -18 .. -30` 暴涨山涧带，`priority: 90`） | ① **双杖探水踩踏脚石稳渡**（需 `poles`）：零湿鞋、`moistureDelta: 0`、`stamina -5%`<br>② **拉紧硬壳鞋套涉浅滩**（需 `hardshell`）：`moistureDelta: +6%`、`stamina -8%`<br>③ **不换步速直接硬冲趟水**：`moistureDelta: +20%`、`stamina -14%`、`coreTemp -0.35℃` | 强化登山杖/硬壳实用联动，首次直观体会湿鞋渗湿 |
| `ch1_huoshaopo_sweat` | 主线事件（`z: -62 .. -92` 且 `slopeDeg >= 12` 或 `innerMoisturePct >= 28`） | ① **脱下羽绒切 1x 轻装稳爬**（若正穿羽绒或高步速）：`wearDown = false`、`paceMode = 1`、`moistureDelta: -12%`、`stamina -6%`<br>② **停步喝保温壶热饮控节律**（需 `thermos` 消耗）：`hydration +28%`、`coreTemp +0.8℃`、`moistureDelta: -5%`<br>③ **咬牙 3x 闷头冲坡**：`moistureDelta: +26%`、`stamina -18%`（触发湿度警示红灯演练教学） | 核心“反直觉失温”教学：爬坡太猛捂汗反而是高海拔失温第一诱因 |
| `ch1_bonsai_overlook` | 章节里程碑（首次跨过 `z <= -144` 抵达盆景园） | 自动解锁 `album_ch1_tangkou`（若此前未检视），弹出 D1 实景明信片汇总：`用时` / `最高湿度 %` / `最低体温` / `剩余水与气罐`<br>① **原地打开营地整备休整**（`triggerCampModal: true`）<br>② **直接继续踏上第二章主脊** | 完成第一章清晰收口，无缝连接 D2 盆景园→导航架 |

---

## 五、UI / HUD / 地图适配

### 5.1 HUD 内层湿度胶囊与地标检视卡（`src/pages/index/index.tsx`）

- **湿度胶囊**：在现有顶栏/生命体征区紧凑新增「内层湿度」显示（`XX%` + 极简水滴/箭头趋势，避免用 emoji）：
  - `< 40%`：干爽青 `#38BDF8`（底板保持冷板岩毛玻璃）
  - `40%–65%`：闷湿琥珀 `#F5B942`
  - `> 65%`：湿冷警示红 `#EF4444`（叠轻微呼吸 `opacity` 提示，仅用 `opacity`）
  - 点击弹出极简说明气泡：`当前失温导热倍率 X.XX×｜脱羽绒稳步或营地炉头烘烤可排湿`。
- **非阻塞式「检视地标」浮标**：当 `state.nearbyInteractableId === 'ban_sign_2560'` 且无弹窗阻挡时，在屏幕中下方操纵区上方浮现紧凑按钮 `检视 · 2560m 禁穿牌`，点击打开带有 `scene-ch1-tangkou.jpg`、`16:9` 图框、警示文字与双选项的地标检视卡。
- **样式红线**：严禁写 arbitrary Tailwind 类名或动态拼 class；仅使用工程已支持的常规 class 或明确内联 style 数值，确保 Taro 小程序编译零样式丢失。

### 5.2 离线 GPS 地图与海拔剖面图（`src/components/AlpineGpsMap.tsx`）

- 更新 `VIEW_BOUNDS` 与 `ELEV_MIN / ELEV_MAX`：
  - `ELEV_MIN = 1750`，`ELEV_MAX = 3820`（纵轴完整容纳 `1800m` 塘口村至 `3771.2m` 拔仙台）；
  - `minZ` / `maxZ` 适配全走廊或当前分章自适应缩放视图（确保第一章路线在迷你地图中清晰舒展，不挤成一团小线）；
- 海拔剖面图显式标注第一章 4 个节点：`塘口 1800`、`2560 禁穿牌`、`2900 营地`、`盆景园 3250`。
- 兼容 `AOTAI_CAMPS` 新增的 `camp_2900` 与 `bonsai_camp` 标记渲染。

### 5.3 设计稿同步（`DESIGN.md`）

- 在 [DESIGN.md](file:///Users/quanxingxiao/workspace/cineforge/douyin-cards/aotai-ridge-trek/DESIGN.md) 的「素材计划与实图验收记录」补充第一章 6 项新增定稿素材行，以及「核心机制升级：三维湿度失温与 6 日章节结构」说明（不写入具体转存 URL，URL 仅落入 `manifest.ts`）。

---

## 六、分步实施顺序与验收标准

### 6.1 改动文件清单与 5 个原子步骤

> 严禁新建、修改或删除 `scripts/` 与 `server/scripts/` 下任何受保护脚本。

1. **步骤 1 · 地图坐标与高程契约**：修改 `src/game/aotai-map.ts`（统一 `ELEVATION_BASE_M = 2800` / `ELEVATION_SCALE = 28`、落实坡度校准、新增 `tangkou_forest` / `bonsai_garden` / `camp_2900` / `bonsai_camp` / `ban_sign_2560` / 第一章路标与 `inStreamZone` 判定）。
2. **步骤 2 · Blender 建模与素材串行转存**：更新 `/Users/quanxingxiao/.gemini/antigravity/brain/c68ab1f1-c495-4e8c-9777-e0cab8aa8f66/scratch/aotai_3d/build_aotai_assets.py` 导出含 4 个新模型的 `aotai_landmarks.glb` → 用 `media_proxy` / 子代理隔离查看预览拼图 → 串行 `interest-card-cli transfer-file`（间隔 `>= 1.25s`）上传 6 项新贴图/剧照 + 新 GLB → 回填 `src/assets/manifest.ts`。
3. **步骤 3 · Chunk 1 地形分块、7 采样器着色器与溪流**：修改 `src/lib/aotai-three.ts`（支持分块构建 Chunk 1 `z: +24..-242`、离线阴影图按块烘焙、7 `sampler2D` 混入 `uMudDiff` + 细节法线、反光浅水溪流平面、绑定 `BanSignPlate`/`WeatheredWood` 材质池、密林→`z=-128` 豁然开朗散布）。
4. **步骤 4 · 三维湿度失温与第一章事件**：修改 `src/game/aotai-data.ts` 与 `src/game/trek-engine.ts`（新增 `innerMoisturePct` 系列状态与导热倍率公式、涉水/闷汗/排湿逻辑、4 个第一章交互/主线/里程碑事件、同步 `moistureDelta` / `unlockAlbumId`）。
5. **步骤 5 · HUD、小地图与设计稿同步**：修改 `src/pages/index/index.tsx`、`src/components/AlpineGpsMap.tsx`、`DESIGN.md`，完成后清理 `.tmp/`。

### 6.2 完整验收命令与截图检查项

```bash
cd /Users/quanxingxiao/workspace/cineforge/douyin-cards/aotai-ridge-trek

# 1. 开工前 CLI 版本检查
interest-card-cli upgrade --check --json

# 2. 串行素材转存（示例，逐项执行并保持开始间隔 >= 1.25s）
interest-card-cli transfer-file .tmp/scene-ch1-tangkou.jpg --json
# ...其余 5 张贴图及新版 aotai_landmarks.glb 逐项串行

# 3. 同步至沙箱并执行全量校验
interest-card-cli push --message "feat(aotai-card): implement chapter 1 tangkou to bonsai camp" --json
interest-card-cli verify --full --json
```

**沙箱浏览器截图与实机验收清单（`douyin-interest-card-browser` + 隔离审图）**：
- [ ] **塘口村起点画面（`z = 0`）**：湿泥松针贴图质感真实、木栏杆落地不悬空、无黑屏/贴图丢失，前方林道清晰可通。
- [ ] **暴涨山涧浅滩（`z = -24`）**：独木桥与溪水反光带自然贴合地面，触发 `ch1_swollen_stream` 弹窗选项联动正常。
- [ ] **2560m 禁穿警示牌特写（`z = -48`）**：真实中文无镜像/无倒置/无模糊，靠近弹出非阻塞「检视地标」按钮，点击呈现 `scene-ch1-tangkou.jpg` 且选择「敬畏折返」能正确进入 `wise_retreat` 复盘。
- [ ] **火烧坡湿度上涨 HUD（`z = -84`）**：穿羽绒开 `2x/3x` 爬升时「内层湿度 %」可见显著上升并切换琥珀/红警示，脱羽绒切 `1x` 或在 2900 营地烘烤可明确降湿。
- [ ] **林线垭口豁然开朗 & 盆景园（`z = -132 .. -150`）**：出林瞬间视野开阔可见云海与远山，抵达盆景园正确弹出 D1 实景明信片汇总卡。
- [ ] **小地图与海拔剖面图**：纵轴正确覆盖 `1750m–3820m`，节点清晰无重叠裁切；全程控制台 **console 零报错**、无 WebGL 纹理单元超限告警。
