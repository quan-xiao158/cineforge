# 《西天大散伙》地下古风说唱 Battle MV — 全曲 36 图视觉素材与 CAS 资产总表（v3.2）

> **执行状态**：**Stage 1 全曲 `03:53.28` 共 `36` 张 Google Flow 原生 `5440×3060`（零水印、`0 积分`）视觉素材已全部生成并质检完毕！**  
> **通道锁定**：已按用户拍板全线统一使用 **Google Flow（Nano Banana 3，`16:9` 原生 `5440×3060` 零水印，`0 积分`）**，不再使用 Bella 通道。  
> **Flow 项目**：`xiyou_diss_battle_v3`（`id = 1e337787-9bb1-45ff-8eb8-ce839306d3f3`）  
> **本地大文件卫生红线**：所有 `2560×1440` RGB `.png` 定稿与 `5440×3060` 原图均保存在 `.gitignore` 忽略目录或 CAS `data/` 中，**严禁提交大体积图片入 Git**。

---

## 一、已定稿归档并入库 CAS 的 21 张核心资产（`0 flow_credits`）

### 1. 场景空镜母版（1 张）
| 文件名（`stories/xiyou_diss_battle/assets/scenes/`） | CAS URI | 原图（`flow_outputs/`） | 规格 / SHA-256 前 12 位 | 质检状态 |
| :--- | :--- | :--- | :--- | :---: |
| `loc_livehouse_master.png` | `asset://xiyou_v3_loc_livehouse_master` | `xiyou_v3_g1_stage/scene-01.jpeg` | `5440×3060` / `02bbb1e1a5e0` | ✅ 通过 |

### 2. 全明星角色独立定妆照（13 张，覆盖主角团 + DJ + 全曲歌词人物 + VIP 吃瓜团）
| 归档文件名（`assets/characters/`） | CAS URI | 原图（`flow_outputs/`） | 对应戏份 / 歌词 | 质检结论 |
| :--- | :--- | :--- | :--- | :---: |
| `char_wukong_hero.png` | `asset://xiyou_v3_char_wukong_hero` | `xiyou_v3_g1_chars/scene-01.jpeg` | `#1 孙悟空`（嘴部 100% 露全，PoC 首帧） | ✅ 通过 |
| `char_tudigong_dj.png` | `asset://xiyou_v3_char_tudigong_dj` | `xiyou_v3_g1_chars/scene-02.jpeg` | 土地公古装 DJ（监听耳机+双黑胶搓盘） | ✅ 通过 |
| `char_tangmonk_hero.png` | `asset://xiyou_v3_char_tangmonk_hero` | `xiyou_v3_g1_chars/scene-03.jpeg` | `#3 唐僧`（嘴部 100% 露全，锦斓袈裟） | ✅ 通过 |
| `char_bajie_hero.png` | `asset://xiyou_v3_char_bajie_hero` | `xiyou_v3_g1_chars/scene-04.jpeg` | `#2 猪八戒`（写实特效妆，留意下獠牙动态） | ✅ 通过 |
| `char_shaseng_hero.png` | `asset://xiyou_v3_char_shaseng_hero` | `xiyou_v3_g2_cast/clip-01.jpeg` | `#4 沙僧 v2`（修短胡须，上下唇/下巴 100% 露全） | ✅ 通过 |
| `char_baigujing.png` | `asset://xiyou_v3_char_baigujing` | `xiyou_v3_g2_cast/clip-02.jpeg` | Phase 1 L09–L10 白骨精（白骨簪冷笑） | ✅ 通过 |
| `char_yuhuang.png` | `asset://xiyou_v3_char_yuhuang` | `xiyou_v3_g2_cast/clip-03.jpeg` | Phase 1 L03 玉皇大帝（二楼端茶心虚眼神） | ✅ 通过 |
| `char_niumowang.png` | `asset://xiyou_v3_char_niumowang` | `xiyou_v3_g2_cast/clip-04.jpeg` | Phase 1 VIP 牛魔王（纯古装人群见 `kf_07`/`kf_21`） | ✅ 通过 |
| `char_honghaier.png` | `asset://xiyou_v3_char_honghaier` | `xiyou_v3_g2_cast/clip-05.jpeg` | Phase 1 VIP 红孩儿（火焰印少年战袍挥拳） | ✅ 通过 |
| `char_rulai.png` | `asset://xiyou_v3_char_rulai` | `xiyou_v3_g2_cast/clip-06.jpeg` | Phase 2 唐僧 L2 如来佛祖（二层禅坐俯视） | ✅ 通过 |
| `char_tieshan.png` | `asset://xiyou_v3_char_tieshan` | `xiyou_v3_g2_cast/clip-07.jpeg` | Phase 2 八戒 L6 铁扇公主（靠柱持扇白眼） | ✅ 通过 |
| `char_nverguo.png` | `asset://xiyou_v3_char_nverguo` | `xiyou_v3_g2_cast/clip-08.jpeg` | Phase 2 八戒 L9–L10 女儿国国王（二楼托腮） | ✅ 通过 |
| `char_change.png` | `asset://xiyou_v3_char_change` | `xiyou_v3_g2_cast/clip-09.jpeg` | Phase 2 唐僧 L9 嫦娥（含端杯八戒同框彩蛋） | ✅ 通过 |

### 3. Batch B — Phase 1 换机位首帧（7 张，已归档至 `keyframes/` 并入库 CAS）
| 归档文件名（`keyframes/`） | CAS URI | 原图（`flow_outputs/xiyou_v3_g3_keyframes/`） | 对应分镜与机位 | 质检结果 |
| :--- | :--- | :--- | :--- | :---: |
| `kf_01_arena_crowd_wide.png` | `asset://xiyou_v3_kf_01_arena_crowd_wide` | `clip-01.jpeg` | `S01` 开场高角度俯拍大圆环 + 土地公 DJ | ✅ 通过 |
| `kf_02_wukong_ots_tang.png` | `asset://xiyou_v3_kf_02_wukong_ots_tang` | `clip-02.jpeg` | `S04/S16` 悟空 3/4 微过肩怼唐僧（口型满分） | ✅ 通过 |
| `kf_03_three_crew_reaction.png` | `asset://xiyou_v3_kf_03_three_crew_reaction` | `clip-03.jpeg` | `S11` 师徒三人斜侧同框社死 | ✅ 通过 |
| `kf_04_tang_flustered_bajie_laugh.png` | `asset://xiyou_v3_kf_04_tang_flustered_bajie_laugh` | `clip-04.jpeg` | `S14` 唐僧僵住攥佛珠 + 八戒捂嘴偷笑 | ✅ 通过 |
| `kf_05_bajie_slacking.png` | `asset://xiyou_v3_kf_05_bajie_slacking` | `clip-05.jpeg` | `S18` 八戒靠柱偷藏白包子木碗 | ✅ 通过 |
| `kf_06_shaseng_statue.png` | `asset://xiyou_v3_kf_06_shaseng_statue` | `clip-06.jpeg` | `S19` 沙僧死鱼眼真雕像被挥手试探 | ✅ 通过 |
| `kf_07_vip_niumowang_honghaier_hype.png` | `asset://xiyou_v3_kf_07_vip_niumowang_honghaier_hype` | `clip-07.jpeg` | `S20–S21` VIP 牛魔王 + 红孩儿前排燥场 | ✅ 通过 |

---

## 二、Batch C + D — 全曲其余 15 张核心分镜首帧（待用户终验归档入库）

工作 PNG 位于 `stories/xiyou_diss_battle/review/flow_batchCD_keyframes/`（原始 `5440×3060` 位于 `flow_outputs/xiyou_v3_g4_batchC/` 与 `xiyou_v3_g4_batchD/`）：

| 编号与文件名 | 原图 | 对应回合与核心用途 | 质检结果 |
| :--- | :--- | :--- | :---: |
| `kf_08_wukong_stage_entrance.png` | `batchC/clip-01.jpeg` | Phase 1 `S03` 悟空破烟入光登场（前景三人框景） | ✅ 通过 |
| `kf_09_bajie_ots_wukong.png` | `batchC/clip-02.jpeg` | Phase 2 `#2` 八戒 3/4 微过肩怼悟空（口型满分） | ✅ 通过 |
| `kf_10_wukong_annoyed_reaction.png` | `batchC/clip-03.jpeg` | Phase 2 `#2` 悟空被怼翻白眼冷笑反应 | ✅ 通过 |
| `kf_11_bajie_diss_tang_wide.png` | `batchC/clip-04.jpeg` | Phase 2 `#2` 八戒指鼻怼唐僧双人中景 | ✅ 通过 |
| `kf_12_bajie_shaseng_diss.png` | `batchC/clip-05.jpeg` | Phase 2 `#2` 八戒调侃沙僧（可见 8 颗骷髅珠） | ⚠️ 可接受/可选微修 |
| `kf_13_bajie_finale_hype.png` | `batchC/clip-06.jpeg` | Phase 2 `#2` 八戒举钉耙高光燥场 | ✅ 通过 |
| `kf_14_tang_ots_wukong.png` | `batchC/clip-07.jpeg` | Phase 2 `#3` 唐僧 3/4 微过肩怼悟空（口型满分） | ✅ 通过 |
| `kf_15_wukong_headache_grimace.png` | `batchC/clip-08.jpeg` | Phase 2 `#3` 悟空捂紧箍咬牙怒视 | ✅ 通过 |
| `kf_16_tang_diss_bajie_panic.png` | `batchD/clip-01.jpeg` | Phase 2 `#3` 唐僧冷笑怼八戒吓怂 | ✅ 通过 |
| `kf_17_tang_boss_command.png` | `batchD/clip-02.jpeg` | Phase 2 `#3` 唐僧大佬压场跪着干 | ✅ 通过 |
| `kf_18_shaseng_snap_mic.png` | `batchD/clip-03.jpeg` | Phase 2 `#4` 沙僧黑化暴怒持麦（口型满分） | ✅ 通过 |
| `kf_19_wukong_bajie_shocked.png` | `batchD/clip-04.jpeg` | Phase 2 `#4` 悟空八戒当场懵逼对望 | ✅ 通过 |
| `kf_20_shaseng_ots_tang_terrified.png` | `batchD/clip-05.jpeg` | Phase 2 `#4` 沙僧过肩吓瘫唐僧 | ✅ 通过 |
| `kf_21_shaseng_kick_luggage_climax.png` | `batchD/clip-06.jpeg` | Phase 2 `#4` 沙僧凌空飞踢行李箱炸裂（VIP 燥场） | ✅ 通过 |
| `kf_22_four_crew_finale_standoff.png` | `batchD/clip-07.jpeg` | 全曲终极四人持麦海报定格（兼横屏总封面） | ✅ 通过 |

---

## 三、下一步（Stage 2：口型 PoC + 反应镜动态试跑）

1. 将本批 15 张首帧经用户确认后归档至 `stories/xiyou_diss_battle/keyframes/` 并入库 CAS（全库 36 张资产就绪）；
2. **Colab `InfiniteTalk` 5 秒中文快嘴口型 PoC**：用 `char_wukong_hero.png` / `kf_02_wukong_ots_tang.png` + `flow_outputs/music/xiyou_reboot_v1/stems/02_wukong_poc_5s_vocals.wav` 验证 **I2V 单图直出** vs **Flow 动态底片 + `InfiniteTalk V2V`**；
3. **Flow 反应镜 `360p` 低成本试跑**：同步用 Flow 对 `S02` 土地公 DJ、`S14` 唐僧僵住+八戒偷笑、`S19` 沙僧真雕像各跑 1 条 `360p` 草稿（每条仅 3–4 积分）验收动态喜剧效果。
