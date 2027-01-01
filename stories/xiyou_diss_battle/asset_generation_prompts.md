# 《西天大散伙》地下古风说唱 Battle MV — Stage A 视觉素材与 CAS 资产总表（v3.1）

> **执行状态**：**Stage 1 全套 21 张 Google Flow 原生 `5440×3060`（零水印、`0 积分`）视觉素材已全部生成并质检通过！**  
> **通道锁定**：已按用户拍板全线统一使用 **Google Flow（Nano Banana 3，`16:9` 原生 `5440×3060` 零水印，`0 积分`）**，不再使用 Bella 通道（避免超时与水印）。  
> **Flow 项目**：`xiyou_diss_battle_v3`（`id = 1e337787-9bb1-45ff-8eb8-ce839306d3f3`）  
> **本地大文件卫生红线**：所有 `2560×1440` RGB `.png` 定稿与 `5440×3060` 原图均保存在 `.gitignore` 忽略目录或 CAS `data/` 中，**严禁提交大体积图片入 Git**。

---

## 一、已定稿归档并入库 CAS 的 14 张核心资产（`0 flow_credits`）

### 1. 场景空镜母版（1 张）
| 文件名（`stories/xiyou_diss_battle/assets/scenes/`） | CAS URI | 原图（`flow_outputs/`） | 规格 / SHA-256 前 12 位 | 质检状态 |
| :--- | :--- | :--- | :--- | :---: |
| `loc_livehouse_master.png` | `asset://xiyou_v3_loc_livehouse_master` | `xiyou_v3_g1_stage/scene-01.jpeg` | `5440×3060` / `02bbb1e1a5e0` | ✅ 通过（无桌椅无人物，暖红灯笼 vs 冷蓝 DJ 烟雾） |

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
| `char_niumowang.png` | `asset://xiyou_v3_char_niumowang` | `xiyou_v3_g2_cast/clip-04.jpeg` | Phase 1 VIP 牛魔王（写实牛角重甲豪笑） | ✅ 通过（纯古装人群见 `kf_07`） |
| `char_honghaier.png` | `asset://xiyou_v3_char_honghaier` | `xiyou_v3_g2_cast/clip-05.jpeg` | Phase 1 VIP 红孩儿（火焰印少年战袍挥拳） | ✅ 通过 |
| `char_rulai.png` | `asset://xiyou_v3_char_rulai` | `xiyou_v3_g2_cast/clip-06.jpeg` | Phase 2 唐僧 L2 如来佛祖（二层禅坐俯视） | ✅ 通过 |
| `char_tieshan.png` | `asset://xiyou_v3_char_tieshan` | `xiyou_v3_g2_cast/clip-07.jpeg` | Phase 2 八戒 L6 铁扇公主（靠柱持扇白眼） | ✅ 通过（Phase 2 可按需换纯古装背景） |
| `char_nverguo.png` | `asset://xiyou_v3_char_nverguo` | `xiyou_v3_g2_cast/clip-08.jpeg` | Phase 2 八戒 L9–L10 女儿国国王（二楼托腮） | ✅ 通过 |
| `char_change.png` | `asset://xiyou_v3_char_change` | `xiyou_v3_g2_cast/clip-09.jpeg` | Phase 2 唐僧 L9 嫦娥（嫌弃斜睨彩蛋） | ✅ 通过（含端杯八戒同框彩蛋） |

---

## 二、Batch B — Phase 1 换机位同框 & 反应首帧（7 张，质检 7/7 通过，待用户终验归档）

工作 PNG 位于 `stories/xiyou_diss_battle/review/flow_batchB_keyframes/`（原 `5440×3060` 位于 `flow_outputs/xiyou_v3_g3_keyframes/`）：

| 编号与文件名 | 原图 | 对应分镜与机位设计 | 质检结果 |
| :--- | :--- | :--- | :---: |
| `kf_01_arena_crowd_wide.png` | `clip-01.jpeg` | `S01` 开场高角度俯拍大圆环 + 远景土地公 DJ | ✅ 通过（纯古装+角面具小妖） |
| `kf_02_wukong_ots_tang.png` | `clip-02.jpeg` | `S04/S16` 3/4 微过肩对喷（悟空 × 唐僧前景虚化） | ✅ 通过（嘴部 100% 露全，口型满分） |
| `kf_03_three_crew_reaction.png` | `clip-03.jpeg` | `S11` 师徒三人斜侧同框社死（唐/猪/沙连戏一致） | ✅ 通过（透明耳麦连戏自洽） |
| `kf_04_tang_flustered_bajie_laugh.png` | `clip-04.jpeg` | `S14` 唐僧僵住攥佛珠 + 后方八戒捂嘴偷笑 | ✅ 通过（5 指自然，耳麦连戏） |
| `kf_05_bajie_slacking.png` | `clip-05.jpeg` | `S18` 八戒靠木柱心虚偷藏白包子木碗 | ✅ 通过（动态留意反手提碗姿态） |
| `kf_06_shaseng_statue.png` | `clip-06.jpeg` | `S19` 沙僧死鱼眼真雕像被古装路人挥手试探 | ✅ 通过（9 颗骷髅珠精准连戏） |
| `kf_07_vip_niumowang_honghaier_hype.png` | `clip-07.jpeg` | `S20–S21` VIP 牛魔王 + 红孩儿前排低角度燥场 | ✅ 通过（100% 纯古装群演） |

---

## 三、下一步（Stage 2：Colab `InfiniteTalk` 5 秒中文快嘴口型 PoC）

- **PoC 首帧输入**：`stories/xiyou_diss_battle/assets/characters/char_wukong_hero.png`（可选再加 `kf_02_wukong_ots_tang.png` 测过肩机位）
- **PoC 干声输入**：`flow_outputs/music/xiyou_reboot_v1/stems/02_wukong_poc_5s_vocals.wav`（`5.000s`，`48 kHz` 单声道无削波，覆盖 L1 全句 + L2 前半句）
- **对比目标**：验证 **模式 A（I2V 单图直出）** vs **模式 B（Flow 运镜底片 + `InfiniteTalk V2V` 重驱）**，通过后封装热机批跑并更新 `video-engine-router/SKILL.md`。
