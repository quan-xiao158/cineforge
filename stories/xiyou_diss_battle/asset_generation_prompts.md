# 《西天大散伙》暗黑国潮 3D 赛博擂台 MV — Stage A 生图提示词手册（v2.0）

> **执行通道**：Google Flow MCP（`flow_generate(type="image")` / `flow_agent_images`）免费 **`0 积分`** 出图 → `flow_download(quality="upscaled")` 获取 **2K 原生横版 `16:9` PNG**  
> **兜底规则**：仅当出现清晰汉字牌匾/文字重绘需求或 Flow 单图连续 2 次构图不达标时，切换至 `gemini-media` MCP（`gemini-nano-banana-3`，`2K`）。  
> **画质铁律**：全部提示词采用**正向物理光学描述**（禁止负向污染词堆砌）；角色眼睛统一写为写实深棕/琥珀瞳孔与细微高光点，**严禁 `starlight / glowing laser eyes`**；需跨多角度复用的场地母版保持 **0 人物纯空镜**；所有角色设定板保持 **`16:9` 横版五格构图**以获得最大单人像素清晰度。

---

## 一、7 张核心定调图（第一批次，锁角色 + 锁空间 + 4 张英雄镜首帧）

### 1. `char_wukong_turnaround_16x9.png`（孙悟空五格 3D 设定板）
- **生成参数**：`aspect_ratio: "16:9"`，纯文生图（定调主角，后续所有悟空镜头均上传此图锁脸锁盔甲）
- **中文意图**：暗黑国潮《黑神话》级写实 3D CG 孙悟空全身三视图（正、侧、背）+ 右侧两幅情绪特写（冷笑怒目、咬牙沉思），战损玄铁鎏金锁子甲 + 残破赤红战袍披风 + 额头暗金赛博微纹紧箍咒 + 粗糙手握盘龙金箍棒。
- **Prompt (EN)**:
  ```text
  Five-panel horizontal character turnaround design sheet in 16:9 widescreen, dark Chinese mythic 3D CG game cinematic style inspired by realistic Unreal Engine 5 rendering. Neutral dark charcoal studio background with soft rim lighting. Left three panels show full-body front view, side profile view, and full rear view of Sun Wukong, a fierce battle-worn Chinese mythic monkey warrior with realistic dark bronze fur, lean muscular build, battered blackened-iron and antique-gold scale armor, tattered crimson cape flowing to mid-calf, leather combat boots, an intricate dark-gold headband engraved with subtle glowing ember-circuit lines tightly around his brow, and a heavy iron-and-gold ringed staff strapped or held firmly across his hand. Right two panels show sharp chest-up close-ups: upper-right displays a fierce cold defiant sneer with clenched jaw and natural dark-amber irises with crisp tiny pinpoint catchlights; lower-right displays a brooding intense side-glare with slightly furrowed brows and weathered battle scars. Hyper-detailed metal scratches, cloth weave, individual fur strands, dramatic chiaroscuro rim light, consistent proportions across all five panels, clean crisp studio presentation with zero text labels.
  ```

### 2. `char_crew_cameos_16x9.png`（唐僧 / 猪八戒 / 沙僧三人定妆设定板）
- **生成参数**：`aspect_ratio: "16:9"`，纯文生图（Phase 1 客串配角 + Phase 2 主角母版预览）
- **中文意图**：暗黑国潮 3D CG 横版三栏全身定妆照（左：唐僧，中：猪八戒，右：沙僧），保持与悟空完全一致的战损写实金属织锦质感。
- **Prompt (EN)**:
  ```text
  Three-column horizontal character lineup sheet in 16:9 widescreen, dark Chinese mythic 3D CG game cinematic style rendered in Unreal Engine 5 realism, dark matte charcoal studio backdrop with crisp cool-blue and warm-gold rim lights. Left column: Tang Sanzang, a lean pale cold-eyed handsome monk in an ornate weathered dark-crimson and obsidian-gold embroidered kasaya robe draped over modern minimalist dark armored gauntlets, holding a sleek brushed-steel retro battle-rap microphone stand, serene yet calculating expression with natural dark eyes and crisp pinpoint catchlights. Center column: Zhu Bajie, a broad heavy-set boorish boar-warrior with realistic coarse dark-bristle features, rugged scarred leather-and-iron cyberpunk street armor, chunky gold chain accents, oversized dark trousers, carrying a battered nine-toothed iron rake over one shoulder, cocky sly grin. Right column: Sha Wujing, a towering stoic dark-skinned warrior monk with thick braided iron beard, necklace of nine weathered carved stone-and-bronze beads, tattered slate-blue armored cloak, grim unblinking neutral gaze, holding a heavy crescent steel spade and strapped wooden travel chest. Unified realistic PBR fabric, weathered metal, subtle neon edge highlights, balanced head-to-body scale across all three heroes, clean full-body framing with zero text labels.
  ```

### 3. `loc_cyber_arena_master_16x9.png`（暗黑国潮 3D 赛博擂台空镜母版）
- **生成参数**：`aspect_ratio: "16:9"`，纯文生图（**0 人物纯空镜**，后续所有室内多机位场景均垫此图锁空间透视）
- **中文意图**：地下巨大暗黑国潮赛博说唱八角笼擂台，空无一人。中央玄铁金属升降圆台，四周排列巨大青铜兽纹战鼓阵，背景矗立朱红赛博霓虹牌坊与冷青干冰雾气，头顶工业聚光灯架交错冷白/琥珀光束。
- **Prompt (EN)**:
  ```text
  Empty wide-angle establishing photograph in 16:9 widescreen of an enormous underground dark Chinese mythic cyberpunk rap-battle arena, zero people on stage or in the seats. At center sits a circular weathered blackened-iron octagonal fight stage etched with faint glowing gold Taoist runes and wet reflective scuffs. Encircling the arena perimeter are colossal antique bronze Chinese war drums mounted on heavy steel industrial rigs, tangled cables, and rugged concrete columns draped with tattered dark-red silk banners. Towering behind the stage rises a massive futuristic crimson-and-obsidian traditional Chinese paifang archway laced with restrained teal and warm-amber neon light tubes, glowing through swirling low-lying dry-ice mist. Overhead industrial truss rigs beam dramatic crisscrossing volumetric shafts of cool-white and molten-gold spotlights through smoky air. Unreal Engine 5 photorealistic PBR textures, cinematic 24mm wide lens, deep atmospheric contrast, blank clean neon frames with zero text letters or logos.
  ```

### 4. `kf_01_intro_silhouette_16x9.png`（`S01` 雾化开场动态英雄镜首帧）
- **生成参数**：`aspect_ratio: "16:9"`，垫图：`char_wukong_turnaround_16x9.png` + `loc_cyber_arena_master_16x9.png`（`[VIDEO · 6s]` 首帧）
- **中文意图**：大远景正背对镜头，孙悟空背影剪影扛金箍棒站在喷涌干冰雾气的中央升降台边缘，四周青铜战鼓阵列冷青微光，多束强背光打穿烟雾形成极具压迫感的开场剪影。
- **Prompt (EN)**:
  ```text
  Cinematic 16:9 wide shot referencing the exact armored Sun Wukong rear silhouette from <Picture 1> inside the exact dark Chinese mythic cyberpunk arena of <Picture 2>. Framed directly from behind at center stage, Sun Wukong stands on the sunken rising iron platform shrouded in surging dense dry-ice fog, his heavy iron-and-gold ringed staff resting diagonally across his right shoulder, tattered crimson cape billowing subtly in the rising updraft. Blinding cool-white and amber overhead volumetric spotlights pierce straight behind him, carving sharp molten-gold rim light around his battered armor shoulders and headband while leaving his back in moody heroic silhouette. Colossal bronze war drums and the futuristic crimson neon paifang archway loom symmetrically in the smoky background. Unreal Engine 5 dark mythic film still, crisp high-contrast cinematic atmosphere, zero text.
  ```

### 5. `kf_02_wukong_tableflip_16x9.png`（`S02` 齐天大圣砸棒出山英雄镜首帧）
- **生成参数**：`aspect_ratio: "16:9"`，垫图：`char_wukong_turnaround_16x9.png` + `loc_cyber_arena_master_16x9.png`（`[VIDEO · 6s]` 首帧）
- **中文意图**：低机位仰拍微侧中景，孙悟空猛然甩袍转身将金箍棒重重顿砸金属擂台地板，裂纹爆出炽热金色电弧与碎屑火星，暗金紧箍微光凛冽，怒目斜视。
- **Prompt (EN)**:
  ```text
  Dramatic low-angle 3/4 medium-wide action keyframe in 16:9 widescreen featuring the exact Sun Wukong from <Picture 1> standing on the circular blackened-iron stage of <Picture 2>. Mid-turn in a powerful crouched stance, Wukong slams the vertical base of his heavy iron-and-gold staff hard into the scarred metal deck, radiating a cracked web of molten-gold sparks, flying grit, and thin electric arcs across the wet floor. His tattered crimson cape whips violently sideways in motion, forehead dark-gold headband lines glowing faintly ember-hot, mouth set in a fierce clenched defiant grimace in side-3/4 profile with realistic dark-amber irises and pinpoint catchlights. Heavy smoky dry-ice clouds swirl around his boots, towering bronze drums and teal-amber paifang neon beams blazing out of focus behind him. Dark mythic 3D CG blockbuster aesthetic, crisp motion-ready composition, zero text.
  ```

### 6. `kf_03_scroll_rip_16x9.png`（`S06` 撕烂金光经卷掀桌英雄镜首帧）
- **生成参数**：`aspect_ratio: "16:9"`，垫图：`char_wukong_turnaround_16x9.png` + `loc_cyber_arena_master_16x9.png`（`[VIDEO · 5s]` 首帧）
- **中文意图**：近中景充满冲击力，孙悟空双手猛力撕裂一卷散发金焰与青蓝故障符文的赛博佛经卷轴，前方青铜供桌倾覆飞起，碎纸火星满屏炸开。
- **Prompt (EN)**:
  ```text
  High-energy cinematic medium action frame in 16:9 widescreen with the exact Sun Wukong from <Picture 1> inside the dark cyberpunk arena of <Picture 2>. Framed in dramatic 3/4 dynamic angle beside a heavy ornate bronze altar table draped in dark-red silk, Wukong grips an ancient glowing golden parchment scroll tightly with both armored hands, wrenching it apart down the center so burning gold embers, frayed parchment scraps, and flickering cyan holographic rune ribbons burst violently outward into the foreground smoke. Beside his knee, a heavy bronze incense burner begins tipping off the altar in billowing ember sparks. His jaw is set fiercely, brows angled sharply down in rebellious fury, crimson cape flaring backward under blazing fiery-orange key light contrasting against cold teal background spotlights. Unreal Engine 5 photorealistic dark mythic cinema frame, zero legible letters or text.
  ```

### 7. `kf_04_huaguoshan_finale_16x9.png`（`S12` 花果山烈焰称王英雄镜首帧）
- **生成参数**：`aspect_ratio: "16:9"`，垫图：`char_wukong_turnaround_16x9.png` + `loc_cyber_arena_master_16x9.png`（`[VIDEO · 5s]` 首帧）
- **中文意图**：史诗大远景低机位仰拍，孙悟空跃上巨大的赛博青铜战鼓台背对镜头张开双臂，金箍棒斜指穹顶，脚下燃起炽烈橙金花果山焰环与漫天飞舞的绯红桃花瓣，压轴爆燃。
- **Prompt (EN)**:
  ```text
  Epic low-angle ultra-wide climax keyframe in 16:9 widescreen featuring the exact Sun Wukong from <Picture 1> conquering the ruined cyberpunk arena of <Picture 2>. Perched heroically atop a colossal tilted bronze war drum towering above the misty floor, Wukong stands viewed from behind in triumphant victory, arms thrown wide, tattered crimson cape soaring upward, holding his gleaming gold-ringed staff raised diagonally toward the rafters. Massive spiraling ribbons of fierce orange-gold flame and swirling luminous peach-blossom petals erupt from the shattered iron ring around the drum, casting molten fiery light across the colossal red paifang archway and dense smoky cavern behind him. Hyper-detailed dark Chinese mythic 3D CG finale frame, blazing amber-versus-obsidian contrast, zero text.
  ```

---

## 二、8 张卡点多机位 2K 静帧批量方案（第二批次，`flow_agent_images` `0 积分`）

首批 7 张通过 `read_file` 逐像素质检后，直接挂载 `char_wukong_turnaround_16x9.png` + `char_crew_cameos_16x9.png` + `loc_cyber_arena_master_16x9.png` 作为 `references`，用 `flow_agent_images` 一次性批量免费产出其余 8 张 `16:9` 2K 静帧：

| 对应镜号 | 目标文件名 | 核心构图与参考绑定 | 备注 |
| :--- | :--- | :--- | :--- |
| `S03` | `still_s03_heaven_hierarchy_16x9.png` | 绑定悟空+空镜；仰拍上方全息神佛阴影俯瞰与青色数据锁链，下方渺小傲立悟空 | 强对比压迫构图 |
| `S04` | `still_s04_headband_closeup_16x9.png` | 绑定悟空；侧脸 3/4 超近特写，暗金紧箍咒纹路泛熔岩金红微光、双拳紧攥棒柄 | 避开正脸嘴型 |
| `S05` | `still_s05_crew_contrast_16x9.png` | 绑定悟空+三人定妆+空镜；前景单膝喘息悟空，后景高处三道全息冷光柱内唐/猪/沙剪影 | 叙事反差神镜 |
| `S07` | `still_s07_tangmonk_mic_16x9.png` | 绑定三人定妆+空镜；冷紫粉霓虹切换，唐僧握老式麦架错愕僵立，脚缠全息红线 | 讽刺开场 |
| `S08` | `still_s08_baigujing_illusion_16x9.png` | 绑定三人定妆+空镜；暗红纱半妖半骨白骨精全息虚影抬手勾引，唐僧双目发直 | 洋红 glitch 卡点 |
| `S09` | `still_s09_cauldron_curse_16x9.png` | 绑定悟空+三人定妆+空镜；唐僧合十冷光符文投影 vs 沸腾熔岩青铜汤锅前悟空横棒挡护 | 橙红过曝脉冲 |
| `S10` | `still_s10_bajie_grass_16x9.png` | 绑定三人定妆+空镜；略俯拍赛博蕨草灯区，八戒抱空钵饭碗与散落包裹躺平装死 | 喜剧三连拍放大 |
| `S11` | `still_s11_shaseng_statue_16x9.png` | 绑定三人定妆+空镜；青蓝孤灯柱垂直打下，沙僧如青铜雕塑笔直扛扁担行李一动不动 | 头顶绿框与汉字由后期叠字 |

---

## 三、逐像素质检清单（Stage A 完成后必查）

1. **角色一致性**：悟空 5 格板与 4 张首帧的紧箍咒纹路、残破赤红战袍、金箍棒环纹、毛发色泽必须统一；配角唐/猪/沙严禁串色串衣。
2. **手指与肢体**：特写/抓卷轴/握棒镜逐张核查 5 指结构、无多余手臂或穿模。
3. **写实眼神**：核查所有近景人物眼珠为写实深棕/琥珀瞳孔 + 微小高光点，无发光激光眼。
4. **场地无乱码**：所有赛博霓虹牌匾与全息框须保持干净无乱码伪汉字，清晰中文大字（`《西天大散伙》`、`花果山称大王`、`满勤奖`）统一由 Stage C 后期叠加（或必要时走 `gemini-media` 垫图 1:1 精修）。
5. **归档规范**：定稿图一律转为标准 RGB `.png` 归档至 `stories/xiyou_diss_battle/assets/` 与 `keyframes/`，并按 `AGENTS.md` 执行 `cineforge asset-ingest` 登记血缘。
