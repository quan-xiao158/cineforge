# 《西天大散伙》地下古风说唱 Battle MV — Stage A 三平台出图提示词手册（v3.0）

> **执行状态**：**待用户号令启动 Stage 1 Batch 1**（当前严禁提前调用 Flow / Bella 出图）。  
> **出图对比协议（三平台 PK 选优）**：每张资产同步在以下 3 个平台各生成 1 张候选，本地拼成带标签三联对比图由用户肉眼拍板选 1 张：
> 1. **Google Flow**（`flow_generate(type="image")` → `flow_download(quality="upscaled")`，原生 **`16:9` 2K PNG**，`0 积分`）
> 2. **Bella API — 即梦 Seedream 5.5**（`doubao-seedream-5.5-edits`，`size: "2048x1152"`，`16:9`）
> 3. **Bella API — GPT Image 2**（`gpt-image-2-edits`，`size: "1536x1024"`，中选后居中无损裁切归一化为 `16:9` RGB `.png`）
>
> **前置提醒**：调用 Bella 前须确认本机代理将 `openapi-ait.ke.com` 放直连（Stage 0 自检时出现 `SSLEOFError`）。  
> **跨平台语法铁律**：所有提示词统一使用**纯自然语言**（已剔除旧版 H3 专用的 `<Picture 1>` 标签），采用**正向电影光学描述**；人物眼睛写实深棕/琥珀瞳孔 + 细微高光点，禁止出现奇幻发光激光眼。

---

## 一、Batch 1（首批 2 组核心母版图 × 三平台各 1 张 = 6 张图）

### 1. `loc_livehouse_master_16x9`（古风地下 Livehouse 舞台空镜母版）
- **用途**：锁定全片唯一的地下破庙/客栈 Livehouse 空间透视、木柱红灯笼布局、暖红 vs 冷蓝烟雾光影对冲与后方 DJ 台位置（0 位西游主角，允许模糊围圈的远景氛围群演或纯空场；本版先出纯空场母版，方便后续稳锁所有机位）。
- **Prompt (EN — 跨三平台通用)**:
  ```text
  Photorealistic 35mm live-action cinema wide establishing photograph in 16:9 widescreen, empty stage with zero people standing on the center platform. Interior of an atmospheric ancient Chinese wooden tavern and weathered temple hall transformed into an underground hip-hop rap battle livehouse. Dark aged timber pillars, rough stone walls, worn wooden floorboards, warm glowing red paper lanterns and flickering brass braziers lining the left and right edges, faded dark vertical cloth banners hanging beside the pillars. At the far rear raised platform stands a full modern DJ booth setup with glowing blue dual vinyl turntables, a compact mixing console, heavy matte-black speaker stacks, and microphone stands on the side edge. Piercing cool-blue and cyan volumetric stage spotlights shine forward from behind the DJ booth through drifting theatrical haze, clashing dramatically with warm amber-orange lantern light along the walls. Directly above the center of the empty wooden stage, one stark crisp overhead white spotlight pools onto the scuffed floor. Shot on ARRI Alexa 35mm lens, shallow authentic film grain, naturalistic shadows, cinematic real-world movie set lighting, clean weathered cloth banners with blank fabric and zero readable text.
  ```
- **中文核对要点**：① 木柱石墙破庙/客栈地下感（非现代夜店、非赛博霓虹）；② 暖橙红灯笼光 vs 后方冷蓝烟雾 DJ 台强对冲；③ 中央木台一束白色顶光留给主角；④ 现代器材（黑胶台、音箱、麦架）自然融入古建筑；⑤ 旗帜保持无乱码伪字（需要汉字竖旗可在后期或垫图补写）。

### 2. `char_wukong_hero_16x9`（孙悟空写实影视特效妆持麦定妆照）
- **用途**：锁定全片主角孙悟空的面容、毛发质感、服饰、金箍与现代金属动圈麦比例；**同时直接用作 Stage 2 Colab `InfiniteTalk` 5 秒中文快嘴口型 PoC 的测试首帧**！因此采用 **3/4 斜正面胸腰以上中近景、嘴唇自然微闭清晰无遮挡**。
- **Prompt (EN — 跨三平台通用)**:
  ```text
  Photorealistic live-action movie still in 16:9 widescreen, medium chest-up 3/4 front portrait of Sun Wukong inside an ancient Chinese wooden underground rap-battle livehouse. High-budget practical cinematic prosthetic makeup aesthetic: authentic weathered face covered with fine natural dark-gold and russet monkey fur along cheekbones, jaw, and brow, distinct rugged cheekbones, expressive fierce dark-amber eyes with realistic natural dark pupils and tiny pinpoint catchlights, and a clearly sculpted human-proportioned jawline and natural lips held in a confident slight smirk (mouth fully unobstructed for speech). Around his forehead sits a scarred antique dark-gold circlet headband. He wears authentic layered battle-worn ancient warrior attire: textured charcoal-and-ochre monk-warrior tunic, frayed dark-bronze shoulder leather armor, tiger-skin sash waist wrap, and a weathered red scarf. His right hand grips a classic modern brushed-silver mesh-grille handheld dynamic microphone held just below chin level so his entire mouth and jaw remain completely clear; a coiled wire earpiece cable tucks lightly behind his ear. Over his left shoulder peeks the dark iron-and-gold end of his wooden-and-metal Ruyi staff. Background softly out of focus showing warm red paper lanterns on aged wooden pillars, dark crowds raised silhouettes, cool-blue hazy DJ spotlights from behind, and a crisp white overhead key light carving sweat sheen and individual fur strands. Shot on 50mm cinema lens, rich film grain, authentic theatrical lighting, zero text or watermarks.
  ```
- **中文核对要点**：① **写实影视特效妆**（不是 3D CG 游戏脸，不是廉价戏服塑料面具）；② **嘴唇与下颌完全无遮挡**（麦克风停在下巴下方，绝对不能挡嘴！）；③ 真实自然深琥珀瞳孔 + 微小高光点（无激光眼）；④ 5 指手指结构正常；⑤ 既有古装战损质感，又有《诸葛亮 VS 司马懿》那种现代金属麦实拍反差。

---

## 二、Batch 2（Batch 1 三平台选定拍板后，再接力垫图启动）

> Batch 2 全部上传 Batch 1 中选的 `loc_livehouse_master_16x9`（锁场地与光影）及 `char_wukong_hero_16x9`（锁影视级实拍肤质与特效妆质感）做参考编辑，保证全员严丝合缝像同一部电影剧组实拍：

| 资产名 | 角色 / 场景定位 | 核心妆造与构图要求（`16:9` 写实电影实拍） |
| :--- | :--- | :--- |
| `char_tudigong_dj_16x9` | **白胡子土地公古装 DJ** | 慈祥又喜感的白胡子矮小老头，戴素色古装小帽与长袍，头上却架着硕大黑色专业监听耳机，双手扶在冷蓝发光双黑胶打碟机上搓盘，身后是冷蓝舞台逆光与烟雾。 |
| `char_tangmonk_hero_16x9` | **唐僧定妆照** | 清瘦冷峻的写实古装俊朗和尚，着细腻暗红织金锦斓袈裟、佩戴佛珠，神情隐忍傲慢又略带社死尴尬感；手持现代银色动圈麦停在下巴下方（供 Phase 1 反应镜与 Phase 2 对喷）。 |
| `char_bajie_hero_16x9` | **猪八戒写实特效妆定妆照** | 敦实粗犷的**写实影视猪脸特效妆**（短硬黑鬃毛、真实粗厚肤质、保留清晰人类下颌与嘴部结构利于后续 Phase 2 口型驱动），敞怀深灰粗布僧衣，斜靠木柱、眼神精明偷瞄、略带心虚喜剧感，手里可捏半块干粮/木碗或动圈麦。 |
| `char_shaseng_hero_16x9` | **沙僧定妆照** | 高大沉稳冷面古装络腮胡汉子，着暗蓝灰色粗麻战袍、颈挂九颗风化古铜/白骨质佛珠串，面无表情如雕塑般笔直站立，肩扛旧木扁担，眼睛直视前方几乎不眨眼。 |
| `kf_livehouse_crowd_16x9` | **群演吃瓜起哄底图** | 同一地下 Livehouse 侧面机位，挤满穿古代粗布衣与简易甲胄的小妖/路人观众，贴身围圈举拳欢呼/张嘴“Oohhh!”起哄，暖灯笼打亮边缘、后方冷蓝烟雾缭绕。 |
| `kf_wukong_vs_crew_ots_16x9` | **3/4 微过肩对峙首帧** | 复刻参考片灵魂机位：前景右侧虚化着唐僧袈裟肩背/侧影，焦点锁死在左侧 3/4 正面持麦前倾怒喷的孙悟空，背后冷蓝顶光与围观举拳群演拉满 Battle 张力。 |

---

## 三、三平台选图质检清单（每批次出图后必查）

1. **实拍真感**：是否真的像《诸葛亮 VS 司马懿》那种电影实拍剧照（肤质、布料褶皱、景深、烟雾体积光），而非 3D 游戏 CG / 插画感？
2. **嘴部可驱动性**：所有未来要进 Colab `InfiniteTalk` 的角色图，**嘴唇和下颌是否 100% 露全、无麦克风/胡须/手掌遮挡**？
3. **光线与色温**：暖红灯笼火把 vs 冷蓝烟雾 DJ 逆光的冷暖对冲是否到位？
4. **手指与文字**：握麦手是否 5 指自然；背景旗帜/灯牌无乱码伪汉字。
5. **归档规范**：用户拍板选中的原图统一无损归一化为标准 RGB `.png` 归档至 `stories/xiyou_diss_battle/assets/` 与 `keyframes/`，并按 `AGENTS.md` 执行 `cineforge asset-ingest` 记录平台、模型与成本血缘；未被选中的候选图保留在已忽略目录或临时对比夹中。
