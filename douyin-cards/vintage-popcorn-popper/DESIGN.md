# 村口老式爆米花 · DESIGN.md

Surface: both（兴趣卡 OpenCard + 兴趣卡落地页 MicroApp，个人页作品 `cardType=post`）
任务与核心交互：卡面 10 秒「老式黑铁葫芦炉 · 99 极限气压开炮」博弈（添炭控火 + 猛摇转炉防焦 + 10 秒到点自动开盖 → 依据停表气压、摇炉均匀度与食材曲线结算 6 大怀旧称号与街坊点评）；落地页（V1.2 Option A）升级为**全屏巨型 3D 旋转大炉主舞台**，物理手感与外卡 **100% 统一**，承接 5 炉连续接力挑战、满巷飘香 Fever（连 3 炉黄金/神级下炉翻倍）、三级装备增益、5 款爆米花口味图鉴、街坊图鉴与六大称号墙。
运行形态：纯客户端，`server_deploy_mode: none`（`status --runtime` 已确认 `server_deploy_mode: none`），持久化全部走本地存储，零外部业务接口请求，不使用 WebView / iframe。

---

## 视觉方向

一句话目标：**1990 年代傍晚胡同村口的一台黑亮铸铁葫芦爆米花炉——红旺煤火把旧砖墙与粗麻袋映得暖橙发亮，右侧黄铜圆形气压表的红针在 99 极限红区剧烈颤抖，开炮瞬间金黄爆米花如烟花满屏喷涌，贪 0.1 秒则炸出蘑菇黑烟把街坊熏成大花脸。**

核心关键词：煤火暖光 · 黑铸铁葫芦 · 黄铜气压表 · 麻袋柳筐 · 砖墙黄昏 · 童年反差喜感。

- **主视觉**：卡面采用极具张力的**「左炉右表」黄金构图**——左侧约 66% 宽度为架在通红煤火盆上的**黑铸铁葫芦转炉 + 粗布麻袋**（`popper-stage`），右侧约 34% 宽度为一块放大的**复古黄铜圆形气压表**（无字表盘底图 `gauge-dial` + 圆心绝对定位纯 CSS 红色指针条 `transform: rotate(-120deg..+120deg)`）。炉体与表盘共同占卡面 Body 的 **65%–75% 高度**，是第一眼绝对焦点，不缩成小缩略图。
- **构图**：上—中—下三段，中部为主。上：细窄 HUD（左本局食材配方标签与受热提示、中实时气压巨字读数、右静音胶囊与唯一入口「去小卖部 ›」）直接落在底板上；中：「炭火呼吸光晕（底）→ `popper-stage` 黑铁葫芦炉与右侧 `gauge-dial` + CSS 红针（中）→ 爆米花金粒 / 焦糊黑烟粒子（前）」三层纵深；下：三键操作栏（「猛摇受热」+「撒老冰糖」+ 红色主 CTA「捂耳开炮！」）。
- **背景利用**：宿主 9:16 背景（90 年代黄昏红砖胡同、暖黄路灯、二八大杠自行车、底部低纹理深暖煤灰 `#1B1410`）从卡面四周露出约 8–12px 边缘与顶部宿主区；Widget 底板使用**暖煤黑半透明色** `rgba(22, 17, 14, 0.82)` 与黄铜暖边框 `rgba(255, 190, 85, 0.32)`，隐约透出黄昏暖光。底板内不再套二级大圆角面板，HUD、炉表舞台、按钮区直接落在底板上，用留白、1px 细线与明暗区分层级。
- **标题与关键字**：
  - 实时气压与结算得分用 `DIN Alternate` 粗数字，暖金 `#FFC46B`（`≥88` 闪红 `#FF4D3B`），配合 `text-shadow: 0 2px 0 #4A1C05, 0 0 10px rgba(255, 149, 26, 0.55)` 形成暖金铸铁高光质感。
  - 结算称号（如「童年爆米花之神」「村口拆迁队长」）用 `DouYin Sans` 强字阶，暖金/炸炉橙红硬投影 `0 2px 0 #3D1405` + 两侧渐隐细铜线招牌横幅；醒目高亮 **「本局定格气压：XX.X（距炸炉仅差 X.X）」**（炸炉显示 `已爆炉超压 +X.X`），激发重玩冲动。
  - 操作按钮字 `DouYin Sans`：主 CTA「捂耳开炮！」用红橙实色 `#E84828` + 暖白字 `#FFF9F2`；次操作「猛摇受热」「撒老冰糖」用老木煤棕 `rgba(58, 38, 24, 0.88)` + 米白字 `#FFF5E0`，搭配位图道具图标 `icon-crank` / `icon-sugar`。
  - 禁止用 emoji 充当图标、道具或人物；禁止重复绘制宿主顶栏标题「童年摇炉爆米花挑战」与宿主底部按钮「摇炉开炸」。
- **高光动效**（仅 `transform` / `opacity`）：
  1. **猛摇加压**：点击「猛摇受热」→ 炉体 `scaleY(0.95) rotate(-1.5deg) → scaleY(1.03) rotate(1.5deg) → 复原`（220ms），同时表盘 CSS 红针平滑跃升、`icon-crank` 快速旋转。
  2. **开炮揭晓 / 炸炉抖动**：极限开炮 `95.0–99.9` 时迸射 16 颗金黄爆米花粒子（`translate` + `scale` + `opacity 1→0`，550ms），结算层 `opacity 0→1 + scale 0.88→1`（280ms）；`≥100.0` 炸炉时舞台水平抖动 `±4px`（260ms）+ 乌黑烟团散开。
  3. 常驻氛围：煤火光晕 `opacity 0.55↔0.92` 1.5s 呼吸；`≥88` 极限红区表盘微颤 + 警告读数脉冲。
- **记忆点**：**「捂耳朵倒计时 + 99 极限气压贪刀博弈 + 3 食材反背板」**——开炉差 0.1 秒从香飘十里的「童年爆米花之神」炸成熏黑胡同的「村口拆迁队长」，配 7 条分层拟音与方言/大爷/小孩配音！

禁止项：层层圆角套娃、emoji 占位图、玻璃拟态、表盘底图带乱码刻度数字、未转存本地路径、外部 API 请求、`web-view` / `iframe`。

---

## 素材清单与视觉规范

统一美术风格：`nostalgic 1990s Chinese childhood street illustration, warm retro gouache texture, glowing coal stove light against warm dusk brick-wall alley, rich golden popcorn texture, crisp details, NO text, NO letters, NO numbers, NO watermarks`。

所有透明底素材严格按 `transparent-assets.md` 采用纯色幕布生图 + `chroma_key.py` 本地抠图 + 棋盘格/深底/白底三底目视质检（25/25 项 `border=0.000`、`spill=0.000`）。最终 HTTPS 地址写入工程外置清单 `media_manifest.json`，再由实现侧同步到 `opencard/src/assets/manifest.ts` 与 `src/assets/manifest.ts`；本设计稿不硬编码临时 URL。

| ID | 用途 / 消费位置 | 生图规格 / 成品尺寸 | 透明 / 幕布 | 实图观察结论 | 资源映射位置 |
| --- | --- | --- | --- | --- | --- |
| `bg-hero` | 宿主 `CardBackgroundUrl`（经 `asset card-background` 合成 1440×2560） | 16:9 · 2720×1530 | 否 | 黄昏红砖胡同拐角小卖部、二八自行车、暖路灯、煤炉蒸气，底部 30% 低纹理深暖煤灰 `#1B1410`，无文字 | `feed/feed-card.json` |
| `app-icon` | 项目方形图标（`publish config --icon`） | 1:1 · 1024×1024 → 512×512 | 否 | 黑铸铁葫芦炉喷出漫天金黄爆米花粒，暖褐微光底，缩至 200px 辨识极佳，无文字 | `publish config` |
| `popper-stage` | 卡面左炉舞台 & 落地页 1 号转炉（静态参考母版） | 3:2 · 2496×1664 → 裁边宽 960 | 是（绿幕 `#00B140`） | 3/4 视角锤纹黑铸铁葫芦炉 + 左侧木柄摇把 + 通红煤火盆 + 右侧系口粗麻袋，三底零绿边零阴影 | `opencard/src/assets/manifest.ts` / `src/assets/manifest.ts` |
| `popper-spin-sheet` | V1.1 摇炉 360° 旋转动画精灵表（卡面 & 落地页） | Blender 5.2.1 Cycles 离线渲染 · 4×4 网格（16 帧行主序 `0..15`，每帧 `320×320`）→ `1280×1280` PNG（`159 KB`） | 是（`film_transparent` 原生透明 RGBA，零边缘光晕） | 摇把朝向观众 3/4 仰俯约 20° 视角：黑铸铁葫芦炉、筋条、黄铜标识筋、前锁扣 T 柄与 L 型木柄摇把绕水平轴每帧 `22.5°` 顺时针 360° 旋转；A 字铆钉铁架、红亮炭盆与左后麻袋 100% 静止锁定 | 同上 |
| `shop-front` | 落地页首屏门面主图 | 3:4 · 1752×2336 → 960×1280 JPEG | 否 | 90 年代放学小卖部，上方木招牌**完全空白**供代码叠「红星放学小卖部」，玻璃糖罐、铁皮机器人、爆米花小车齐全，底部 25% 渐暗至 `#16110E` | `src/assets/manifest.ts` |
| `gauge-dial` | 卡面与落地页右侧黄铜气压表底图 | 3×2 格 · 360×360 正方居中 | 是（品红幕 `#FF00FF`） | 复古抛光黄铜圆表盘，内弧绿→琥珀→红三段色带，**零数字零指针零眩光**，圆心严格居中适配 CSS 红针旋转 | 同上 |
| `basket-popcorn` | 甜玉米满筐结果图 | 3×2 格 · 420×420 | 是（品红幕 `#FF00FF`） | 冒尖金黄奶油玉米爆米花竹匾，三底零紫边 | 同上 |
| `basket-rice` | 大米花满筐结果图 | 3×2 格 · 420×420 | 是（品红幕 `#FF00FF`） | 蓬松雪白大米花竹匾，颗粒分明，三底零紫边 | 同上 |
| `basket-ricecake` | 年糕片满筐结果图 | 3×2 格 · 420×420 | 是（品红幕 `#FF00FF`） | 酥脆金黄膨化年糕片竹匾，焦香诱人，三底零紫边 | 同上 |
| `basket-raw` | 早产夹生低分结果图 | 3×2 格 · 420×420 | 是（品红幕 `#FF00FF`） | 浅底竹匾内硬邦邦半生黄玉米粒，三底零紫边 | 同上 |
| `basket-burnt` | 炸炉焦炭结果图 | 3×2 格 · 420×420 | 是（品红幕 `#FF00FF`） | 乌黑焦炭玉米渣破筐，轮廓利落无飘烟残留 | 同上 |
| `basket-halfburnt` | V1.1 受热不均「半边黑锅侠」结果图 | 1:1 · 420×420 | 是（品红幕 `#FF00FF`） | 圆形竹匾对半分明：左半乌黑焦炭爆米花团、右半浅黄生硬玉米粒，三底零紫边零孔洞 | 同上 |
| `char-*-happy` | 5 位街坊满意胸像（`grandpa`/`boy`/`girl`/`student`/`auntie`） | 5 等分横排 · 340×340 贴底 | 是（绿幕 `#00B140`） | 统一水粉暖调与头身比，无绿衣，笑容生动 | 同上 |
| `char-*-shocked` | 5 位街坊炸炉/硌牙喜剧胸像（同 5 人一一对应） | 5 等分横排 · 340×340 贴底 | 是（绿幕 `#00B140`） | 由 happy 参考图精修生成，黑烟花脸/捂牙/捂耳神态鲜明，无裁手零绿边 | 同上 |
| `icon-crank` ~ `icon-coin` | 8 枚怀旧道具/升级图标（`crank`/`sugar`/`mug`/`corn`/`sausage`/`maltsugar`/`megaphone`/`coin`） | 4×2 格 · 240×240 | 是（品红幕 `#FF00FF`） | 摇把、老冰糖、红搪瓷缸（无字）、金玉米棒（干壳无绿叶）、烤淀粉肠、旋涡麦芽糖、高音大喇叭、无字铝分币，三底零紫边 | 同上 |

### 10 条音频资产清单（分层 Foley 拟音 + 神经语音，单声道 44.1kHz 64kbps MP3，均 `< 26 KB`）

| ID | 触发时机 | 时长 | 台词 / 音效描述 |
| --- | --- | --- | --- |
| `sfx_crank` | 猛摇转炉（仅转圈加均匀度，不升压） | `0.52s` | 铸铁棘轮嘎吱摇把声 + 煤火噼啪声 |
| `sfx_coal` | 添炭加火（纯火控气压） | `0.56s` | 铁煤铲清脆叮当 + 煤块落入炭火 + 暖呼火苗腾起声与余烬噼啪 |
| `sfx_scorch_voice` | V1.3 焦锅首次触发（距结束 `>2.8s` 且气压 `<88`） | `1.65s` | 警示敲锅 + 热铁焦滋与噼啪声 + 「哎呀，锅底要焦啦，快摇炉！」 |
| `sfx_warn_voice` | 气压首次升至 `≥ 88` 或倒计时 `≤ 2.8s` | `1.80s` | 急促气压滴答 + 「快捂耳朵！要响啦！」 |
| `sfx_pop_god` | `god`（童年爆米花之神） | `2.82s` | 浑厚「嘭——！」炮响 + 金花倾泻 + 「哇！九十九极限开炮，香飘十里！」 |
| `sfx_pop_good` | `master`（十里飘香老师傅） | `2.57s` | 干脆「嘭！」+ 柳筐哗啦 + 大爷「金黄酥脆，满当当一柳筐！」 |
| `sfx_pop_shy` | `shy`（捂耳小怂包，微熟欠火候） | `3.17s` | 轻柔「噗！」+ 爆米花轻摇 + 轻铃 + 「噗！挺香挺安全的，就是火候还差一口气，下回多添勺炭冲红区！」 |
| `sfx_pop_early` | `early`（硌牙铁齿王，`< 65.0`） | `3.04s` | 泄气「噗嗤」+ 铁盆豆子脆响 + 大爷「哎哟喂，全是生玉米豆，差点崩掉假牙！」 |
| `sfx_pop_uneven` | `uneven`（半边黑锅侠，摇炉 `<3` 或均匀度 `<55%`） | `2.74s` | 闷响「噗通」+ 「光烧火不摇把，一半焦黑一半生！」 |
| `sfx_pop_explode` | `explode`（村口拆迁队长，`≥ 100.0`） | `3.15s` | 巨响「轰隆——！」+ 锅盖打转 + 大鹅惊叫 + 「完啦！三条胡同的大鹅都震飞啦！」 |

---

## OpenCard 主题 token（写入 `opencard/src/app.css` `:root`）

面板材质：**复古暖煤黑半透明底板**，与黄昏砖墙背景同色系；黄铜暖线勾勒边界，煤棕做交互项暗面，开炮红橙 `#E84828` 做唯一高饱和主操作。

```css
--widget-bg: rgba(22, 17, 14, 0.82);
--widget-border: rgba(255, 190, 85, 0.32);
--widget-shadow: 0 8px 24px rgba(0, 0, 0, 0.48);
--text-primary: #FFF5E0;
--text-secondary: rgba(255, 236, 204, 0.85);
--text-tertiary: rgba(255, 224, 180, 0.64);
--text-quaternary: rgba(255, 224, 180, 0.42);
--text-disabled: rgba(255, 224, 180, 0.30);
--text-inverse: #241104;
--line-primary: rgba(255, 190, 85, 0.62);
--line-default: rgba(255, 218, 168, 0.16);
--line-subtle: rgba(255, 218, 168, 0.08);
--bg-primary: rgba(255, 166, 41, 0.22);
--bg-default: rgba(255, 255, 255, 0.07);
--bg-subtle: rgba(255, 255, 255, 0.04);
--item-bg: rgba(58, 38, 24, 0.88);
--item-border: rgba(255, 190, 85, 0.26);
--item-text: #FFF5E0;
--item-selected-bg: #FFA629;
--item-selected-border: #FFD480;
--item-selected-text: #241104;
--result-bg: rgba(20, 13, 10, 0.90);
--result-border: rgba(255, 196, 107, 0.48);
--cta-bg: #E84828;
--cta-fg: #FFF9F2;
--status-warning: #FFB84D;
--status-success: #7BD88F;
--status-info: #7FA8C9;
--status-error: #FF3B2F;
--status-success-bg: rgba(123, 216, 143, 0.18);
--status-success-border: rgba(123, 216, 143, 0.60);
--status-error-bg: rgba(255, 59, 47, 0.20);
--status-error-border: rgba(255, 59, 47, 0.64);
```

气压分区色（双端共用）：欠压 `#7FA8C9` · 渐香 `#FFB84D` · **黄金满锅 `#FF951A`** · **封神极限 `#FF3B2F`** · 炸炉 `#1F1917`。

---

## 核心玩法参数（V1.3 物理彻底解耦 + 双维显式评分 + 6 档独立语音）

- **摇炉与气压彻底解耦（双端 100% 同步）**：`CRANK_PRESSURE_NUDGE = 0`。猛摇转炉只负责 3D 炉身 360° 惯性旋转、受热均匀度 `+18%`、清除焦锅计时与播放 `sfx_crank`。
- **炭火纯控制气压**：`INITIAL_FIRE_LEVEL = 48`、`FIRE_DECAY_PER_SEC = 12`、`COAL_ADD_STEP = 25`。
  - `微火 (<30)`：**降压**（`-1.5/s ~ -7.0/s`，气压表显示蓝字 `↓`）
  - `旺火 (30–68)`：**升压**（`+5.5/s ~ +15.0/s`，气压表显示金字 `↑`）
  - `烈火 (>68)`：**飙压**（`+15.5/s ~ +26.0/s`，气压表显示红橙 `↑↑`）
- **双维显式评分**：总分 = `生熟度 (0–65)` + `均匀度 (0–35)` + `好锅原料奖励分`，双端结算卡同步展示 `熟度 XX/65 · 均匀 XX/35`。
- **6 档独立语音 + 实时焦锅提醒**：`god`/`master`/`shy`/`uneven`/`early`/`explode` 一一对应 6 条独立 MP3；高火未摇首次触发焦锅且距结束 `>2.8s`、气压 `<88` 时播放 `sfx_scorch_voice`。
- **V1.4 结算防误触右上角 `×`**：双端结束一炉进入结算/揭晓态后，**底栏彻底置为无点击静态提示**（杜绝玩家连点添炭/摇炉瞬间误关或误跳走）；仅允许点击卡片**右上角显眼黄铜圆框 `×`** 关闭并进入下一炉/回到待机（附 `350ms` 幽灵触控锁）；外卡唯一落地页入口 `去小卖部 ›` 始终常驻顶栏右侧远离拇指连点区。
- **定制循环背景音乐 (`BgMusicUrl`)**：`村口放学胡同`（纯器乐无歌词，竹笛 + 琵琶 + 木吉他 + 低音提琴 + 轻木鱼，96 BPM F 大调 16 小节无缝循环）→ `https://lf-aihub.douyinvod.com/obj/developer/card_7723492847491582756_ext/f10bfeba8a5f.mp3`（`BgmConfig`: `auto_play: true`, `landing_behavior: "continue"`, `bgm_ducking_volume: 0.2`）。

### 1. 三食材参数表（卡面每局随机轮换 & 局间可切换预览，落地页共用）

| ingredientId | 名称 | 升温曲线（底火基础 / 加速阈值 / 加速后） | 黄金满锅区 | 封神极限红区 | 特色加分 | 满筐竹匾图 |
| --- | --- | --- | --- | --- | --- | --- |
| `corn` | 甜玉米 | `+5.2/s` → `≥75` 后 `+10.5/s` | `86.0–94.9` | `95.0–99.9` | 标准手感 | `basket-popcorn` |
| `rice` | 大米花 | `+4.8/s` → `≥72` 后 `+14.0/s` | `85.0–94.9` | `95.0–99.9` | 极限红区 `+5` 奖励分 | `basket-rice` |
| `ricecake` | 年糕片 | `+5.8/s` → `≥78` 后 `+12.5/s` | `86.0–95.9` | `96.0–99.9` | 极限红区 `+8` 奖励分 | `basket-ricecake` |

共同操作手感：每次点 **「猛摇受热」** 立即 `+6.5` 气压、`均匀度 +14%`（摇炉 ≥ 3 次免受热不均惩罚，≥ 5 次满均匀度）；**「撒老冰糖」** 限用 1 次（气压 `50–88` 期间触发得 `+8` 甜香分与金闪粒子）；`≥100.0` 自动触发炸炉！

### 2. 六大怀旧反差称号体系

| `titleId` | 称号 | 触发条件（按序匹配） | 结算角色 & 表情 | 经典点评台词 |
| --- | --- | --- | --- | --- |
| `demolition_captain` | **村口拆迁队长** | 气压 `≥ 100.0` 炸炉 | `auntie` shocked | 「轰隆一声响，三条胡同的大鹅都被你震飞啦！」 |
| `tooth_breaker` | **硌牙铁齿王** | 开炉气压 `< 65.0` | `grandpa` shocked | 「全是硬邦邦生玉米豆，大爷假牙差点崩掉半颗！」 |
| `uneven_hand` | **半边黑锅侠** | 未炸炉但摇炉 `< 3` 次 | `student` shocked | 「光烧火不摇把，一半焦黑一半生，白瞎二两糖！」 |
| `pop_god` | **童年爆米花之神** | 处于当前食材封神极限红区且总分 `≥ 94` | `boy` happy | 「99极限卡点开炮！嘭一声香飘十里，整条街小孩都馋哭了！」 |
| `full_basket` | **十里飘香老师傅** | 总分 `80–93`（或黄金满锅区达标） | `grandpa` happy | 「金黄酥脆满当当一柳筐，老冰糖挂霜甜滋滋！」 |
| `timid_popper` | **捂耳小怂包** | 其余 `65.0–85.9` 提前开炉 | `girl` shocked | 「手松早啦，才爆了半麻袋，下次再胆大憋半秒！」 |

---

## OpenCard（兴趣卡卡面）

Layout: 无（按 widget 最小骨架自定义）
宿主边界：宿主已展示标题「童年摇炉爆米花挑战」与底部按钮「摇炉开炸」，卡内不重复标题与宿主底部按钮。任何状态下卡内跳转入口「去小卖部 ›」/「去小卖部经营」恰好 1 个。

### 两档布局预算

- **小档 `343×300`**：HUD 24px + 左炉右表舞台约 184px（`popper-stage` 按比例展示、右侧 `gauge-dial` 约 `86×86px`）+ 底部三键 40px；结算改**左图右文**（左侧 72×72 竹匾/街坊图 + 右侧 `XX.X（距炸炉仅差 X.X）` 读数、称号与双按钮）。
- **中档 `370×442`**：舞台通过 `flex: 1 1 0; min-height: 0` 接收全部余高（约 318px），左炉放大且下方展示受热均匀度进度条与三食材切换预览，右侧黄铜气压表放大至 `116×116px`；结算改**上图下文**（居中满筐/焦炭竹匾大图 + 街坊点评胸像 + 极限气压差值钩子 + 双按钮贴底）。

### 音效与触感

- 经 `useCardTaro((taro) => ...)` 调用 `taro.createInnerAudioContext()`（`obeyMuteSwitch = false`，监听 `onError` 静音降级，组件卸载 `destroy()`），HUD 配备紧凑静音切换胶囊（默认开启）。
- 触发 `taro.vibrateShort()`（摇炉/撒糖）与 `taro.vibrateLong()`（封神开炮/炸炉）。
- 本地存档键：`popcorn_card_v1`（含 `schemaVersion: 1`）。

---

## MicroApp（兴趣卡落地页 · V1.2 Option A 全屏大炉统一版）

整页深暖煤褐 `#1E140E` → `#100B08` 纵向连续视觉面，与外卡共享全部素材 ID、色值 token、33ms 物理循环、16 帧 3D 朝前摇把旋转精灵、焦锅浓烟预警与 8 条音效/语音。单页 `pages/index/index` 通过状态切换承接五态（禁止 tabBar 与外部接口）：

1. **态一 · 红星放学小卖部首屏**：`shop-front` 主图满宽占首屏上半，顶部空白木招牌由代码叠加「红星放学小卖部」；`from=card` 时顶部插入开炉战绩承接牌（含极限气压与点亮称号，解锁专属配方 **「奶油蜂蜜黄金玉米花 & 焦糖膨化年糕片」**）；展示摊主段位（`胡同摇炉工 → 校门口孩子王 → 什锦零食大亨 → 90年代童年传说`）、铝分币、历史最佳、称号墙进度、主 CTA「拉铃开张」与四枚 Hub 入口（`装备升级 / 口味图鉴 / 街坊图鉴 / 称号墙`）。
2. **态二 · 全屏巨型 3D 转炉主舞台（`375×812` 单屏零滚动）**：彻底移除旧版烤肠机、麦芽糖罐与手动「捂耳开炮」键，改为 **5 炉连续接力**，每炉物理与外卡 **100% 统一**：
   - 顶栏（`收摊` / `第 X/5 炉` / 铝币与 `满巷飘香×2` 徽标 / 静音开关）
   - 当前街坊点单条（1 位 `44px` 头像 + 风味标签 + 点单趣话 + 3 格连香 Fever 条，连出 3 炉黄金/神级下一炉赏钱翻倍）
   - 上方遥测主行（左 `10.0s` 巨字倒计时 + `<=3.0s` 脉冲预警 + 黄金/神区阈值；右 `116×116` 黄铜气压表盘 + 纯 CSS 旋转红针 + 气压读数）
   - **正中 `228×228` 巨型 3D 旋转黑铁葫芦炉**：直点炉身或下方按钮均触发 360° 惯性旋转（即时 +1 帧）；动态煤火光晕 + 添炭火花；高对比烟灰焦锅浓烟与脉冲红标 **`锅底要焦！快摇炉！`**（`fire>=45 && 未摇>1.4s`）
   - 双进度条（`炭火 · 微火/旺火/烈火 XX%` + `受热均匀 · 摇X次 XX%`）+ 极简双键底栏（**`添炭加火`** + **`猛摇转炉`**）+ 单行装备加成条
   - **每炉开盖揭晓浮层**：到点 `0.0s` 或超压 `>=100.0` 自动开炮，展示结果竹匾（含 `basket-halfburnt`）、街坊头像、称号横幅、定格气压差值、本炉赏钱与 **`下一炉 (X/5)`** / **`查看本场收摊结算`**。
3. **态三 · 三级大炉装备升级**：`村口高音大喇叭`（炭火自然衰减 `-10%/级`、每炉基础赏钱 `+12%/级`）、`厚壁精钢防爆炉`（烈火飙压 `-8%`、黄金区下限 `-1.0`、焦锅均匀度衰减 `-15%/级`）、`搪瓷百宝箱糖罐`（黄金/神区额外赏钱 `+15%/级`）。
4. **态四 · 口味图鉴、街坊图鉴与称号墙**：聚焦 **5 款爆米花风味**（`甜玉米 / 大米花 / 年糕片` + 卡面限定 `奶油蜂蜜黄金玉米花 / 焦糖膨化年糕片`）、5 位胡同街坊与统一判定规则的六大怀旧称号墙。
5. **态五 · 五炉收摊结算**：展示总营收、最高气压、好炉数、最高连香、完成炉数（`X/5`）、最佳称号与竹匾、新解锁口味/街坊及「回小卖部 / 再摇五炉」双操作。

跨端跳转：`navigateToMiniProgram` 传 `pages/index/index?from=card&score=${score}&title=${titleId}&pressure=${pressure}&ingredient=${ingredient}`；落地页独立存储键：`popcorn_shop_v1`（含 `schemaVersion: 1`，读取时自动过滤旧版 `sausage`/`maltsugar` 脏键）。

---

## 视觉交接契约

> 8 张母版插画已完成 `gemini-nano-banana-3` 生成与逐张目视质检；25 张透明切片已完成 `chroma_key.py` 三底（棋盘格/深底/白底）质检，全部 `border=0.000`、`spill=0.000`；7 条分层拟音与中文语音 MP3 已由 `@audio-producer` 合成验证。待上传完成后由 `@game-dev` 同步创建 `opencard/src/assets/manifest.ts` 与 `src/assets/manifest.ts` 并回填 `feed/feed-card.json`（届时执行 `check-design.py` 校验 `ok: true`）。

```json
{
  "surface": "both",
  "mode": "image",
  "nativeReason": null,
  "basis": "题材为极具烟火气的 90 年代老式黑铁葫芦爆米花机与放学小卖部，核心玩法依赖真实黄铜气压表盘、铸铁葫芦炉、三食材满筐/生豆/焦炭竹匾对比及街坊喜剧表情，必须使用插画图片素材。",
  "visualFocus": "卡面：左炉右表黄金构图（黑铸铁葫芦炉架在通红煤火上 + 右侧黄铜气压表盘配纯 CSS 旋转红针）占 Body 65%-75%；落地页：首屏空白招牌的红星放学小卖部插画延续同一暖煤灰复古水粉语言，经营态复用同一套炉台、表盘、道具与街坊胸像。",
  "assets": [
    {"id": "popper-stage", "role": "scene", "status": "ready", "resourceFile": "feed/feed-card.json", "observation": "3/4 视角黑铸铁葫芦炉 + 左侧木柄摇把 + 通红煤火盆 + 右侧系口粗麻袋，绿幕抠图三底零绿边零阴影，主体质感突出。"},
    {"id": "popper-spin-sheet", "role": "scene", "status": "ready", "resourceFile": "feed/feed-card.json", "observation": "V1.1 Blender 5.2.1 离线渲染 4x4 精灵表（1280x1280，16 帧行主序，每帧 320x320，159KB 原生 RGBA 透明底）：摇把朝前 3/4 视角，铁架炭盆麻袋完全静止，葫芦炉与木柄摇把每帧 22.5° 旋转一周，经复古水粉暖调调色与三底质检零光晕。"},
    {"id": "gauge-dial", "role": "subject", "status": "ready", "resourceFile": "feed/feed-card.json", "observation": "360x360 正方居中抛光黄铜圆表盘，内弧绿-琥珀-红三段清晰，无数字无指针无眩光，品红幕三底零杂边，适配 CSS 红针精准旋转。"},
    {"id": "basket-popcorn", "role": "subject", "status": "ready", "resourceFile": "feed/feed-card.json", "observation": "420x420 满筐金黄奶油玉米爆米花，竹匾纹理与爆米花光泽清晰，品红幕三底零紫边。"},
    {"id": "basket-rice", "role": "subject", "status": "ready", "resourceFile": "feed/feed-card.json", "observation": "420x420 满筐雪白蓬松大米花，颗粒质感分明，品红幕三底零紫边。"},
    {"id": "basket-ricecake", "role": "subject", "status": "ready", "resourceFile": "feed/feed-card.json", "observation": "420x420 满筐金黄酥脆膨化年糕片，色泽诱人，品红幕三底零紫边。"},
    {"id": "basket-raw", "role": "subject", "status": "ready", "resourceFile": "feed/feed-card.json", "observation": "420x420 浅筐硬邦邦半生黄玉米粒，与满筐形成强烈对比，品红幕三底零紫边。"},
    {"id": "basket-burnt", "role": "subject", "status": "ready", "resourceFile": "feed/feed-card.json", "observation": "420x420 乌黑焦炭玉米渣破筐，轮廓利落无飘烟残留，品红幕三底零紫边。"},
    {"id": "basket-halfburnt", "role": "subject", "status": "ready", "resourceFile": "feed/feed-card.json", "observation": "V1.1 420x420 竹匾半焦半生结果图（左焦炭右生豆），品红幕抠图三底零紫边零孔洞。"},
    {"id": "char-grandpa-happy", "role": "subject", "status": "ready", "resourceFile": "feed/feed-card.json", "observation": "340x340 贴底慈祥白胡子老爷爷笑捧爆米花，绿幕三底零绿边。"},
    {"id": "char-boy-shocked", "role": "subject", "status": "ready", "resourceFile": "feed/feed-card.json", "observation": "340x340 贴底红领巾小男孩黑烟花脸张大嘴惊呆，绿幕三底零绿边。"},
    {"id": "shop-front", "role": "scene", "status": "ready", "resourceFile": "feed/feed-card.json", "observation": "960x1280 3:4 90 年代放学小卖部门面，顶部空白旧木招牌供叠字，玻璃糖罐与爆米花车齐全，底部渐暗至 #16110E。"}
  ],
  "states": [
    {
      "surface": "OpenCard",
      "state": "initial",
      "focalContent": "左炉右表实时受热舞台：黑铸铁葫芦炉摇晃加压 + 右侧黄铜表盘红针摆动 + 底部三键操作栏",
      "assetIds": ["popper-stage", "gauge-dial"],
      "small": "343x300：HUD 24px 与底部三键 40px 保持紧凑，Body 约 184px 采用左炉（约 66%）右表（约 86x86px）横排等比缩放，不压扁不变形，无溢出。",
      "larger": "370x442：Body 通过 flex: 1 1 0; min-height: 0 接收约 318px 余高，葫芦炉等比放大并在下方显示受热均匀度槽与三食材切换预览，黄铜表盘放大至 116x116px。"
    },
    {
      "surface": "OpenCard",
      "state": "result",
      "focalContent": "竹匾开炉结果 + 街坊点评表情 + 本局定格气压（距炸炉仅差 X.X）+ 六大称号横幅 + 再来一炉/去小卖部经营",
      "assetIds": ["basket-popcorn", "basket-rice", "basket-ricecake", "basket-raw", "basket-burnt", "char-grandpa-happy", "char-boy-shocked"],
      "small": "343x300：左图右文布局，左侧 72x72 结果/表情定比例展示，右侧气压差值钩子、称号与双按钮同行，零裁切。",
      "larger": "370x442：上图下文布局，居中展示大尺寸竹匾结果图与街坊胸像点评，下方完整呈现气压差值、称号横幅与经典台词，双按钮贴底。"
    },
    {
      "surface": "MicroApp",
      "state": "result",
      "focalContent": "红星放学小卖部首屏门面（含空白木招牌代码叠字、from=card 承接牌、段位与拉铃开张按钮）及 V1.2 全屏 228px 巨型 3D 转炉五炉接力主舞台",
      "assetIds": ["shop-front", "popper-spin-sheet", "gauge-dial", "basket-popcorn", "basket-halfburnt", "char-grandpa-happy"],
      "small": "375x812：首屏门面满宽上半、段位/分币与四枚 Hub 直达；游戏态单屏零滚动容纳顶栏、当前街坊条、10s倒计时+116px黄铜表盘、228px 3D转炉、双进度条与双键操作栏。",
      "larger": "390x844：门面主图等比放大，巨型 3D 转炉居中舒展、呼吸留白均衡，无空高色带或裁切。"
    }
  ]
}
```
