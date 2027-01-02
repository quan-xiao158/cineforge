# 《电流生死战：A.C. vs D.C.》（特斯拉 VS 爱迪生）定稿母带工程档案

## 1. 定稿母带信息（已锁版存档）
- **定稿曲名**：`【定稿存档】电流生死战：特斯拉 VS 爱迪生 (01:38)`
- **定稿 Clip ID**：`f73e2079-1032-493d-bf7b-f320f515f78a`（镜像备份 ID：`18b0b397-c17a-425e-9685-e9b19fb3e40f`）
- **在线试听链接**：https://suno.com/song/f73e2079-1032-493d-bf7b-f320f515f78a
- **母带规格（当前草样底座）**：`v6-mini` · 总时长 **`98.51s`（`01:38.51`）** · 实测速度 **`95.1 BPM`** · 调性 **`F minor`（4/4 拍）**
- **同目录配套时间轴数据**：`master_audio_archive.json`（含全曲 `459` 个字词毫秒级卡拉 OK 时间戳 `lyrics_alignment` 与全部节拍重拍点 `audio_analysis`，可直接喂给 `build_beat_cut.py` 与 `InfiniteTalk` 口型切片）

## 2. 定稿五段式毫秒时间轴
| 段落 | 起止秒数 | 净时长 | 核心内容 |
| :--- | :--- | :--- | :--- |
| **开场短前奏** | `00:00.00 – 00:04.40` | `4.40s` | 2 小节巴洛克羽管键琴冷冽拨弦 + 工业 Boom-Bap 鼓组蓄力 |
| **第一回合（特斯拉）** | `00:04.40 – 00:45.43` | `41.03s` | 冷冽青年高男中音 16 句先攻（`/i/` 中英通押） |
| **中场原版衔接** | `00:45.43 – 00:54.89` | `9.46s` | 原版搓盘与重拍过渡（MV 全场反应 + DJ 搓盘 + 爱迪生吐雪茄入光转场窗口） |
| **第二回合（爱迪生）** | `00:54.89 – 01:36.57` | `41.68s` | 粗粝威压烟嗓重低音 16 句逐条反杀（`/oʊ/` 中英通押） |
| **收尾急停** | `01:36.57 – 01:38.51` | `1.94s` | `C.E.O.! (Pay me!)` 落音后两秒利落收刀 |

## 3. 后期开通 Suno Pro / Premier 后的两种升级与导出路径

开通会员后无需重抽盲盒，直接基于 `f73e2079-1032-493d-bf7b-f320f515f78a` 执行：

1. **路径 A（直接导出当前一模一样的定稿音频 + 获取商用授权）**：
   - 调用 `audio-download(id: "f73e2079-1032-493d-bf7b-f320f515f78a", confirm: true)`（消耗 `1` 次月度付费下载额度，导出 `16-bit / 48 kHz WAV` 并解锁该曲商用权）。
2. **路径 B（用旗舰 `v6.1` + `Max Mode` 锁原曲旋律高清升级音质与声纹一致性）**：
   - 调用 `audio-covers-create` 对 `f73e2079-1032-493d-bf7b-f320f515f78a` 发起高清翻唱重制：
     - `model`: `"v6.1"`
     - `max_mode`: `true`（锁死全曲前后音色一致性，消除第 9 句跨语种声纹漂移）
     - `controls`: `{ "variety": 0, "audio_influence": 0.80, "style_influence": 0.70 }`
     - `negative_style`: `"erhu, guzheng, choir, unison vocals, heavy autotune, acoustic guitar, mumble rap"`
     - `lyrics`: 显式传入下方第 4 节完整定稿歌词（注意：MCP Cover 接口必须传 `lyrics`，否则会输出纯伴奏）。
   - 试听满意后再调用 `audio-download` 导出 `48 kHz WAV`，在 `cineforge` 执行 `-14.0 LUFS / -1.0 dBTP` 响度标准化并调用 `cineforge asset-ingest` 入库。

## 4. 定稿双回合 Style Box 与完整唱词

### Pass 1 Style Box（特斯拉）
```text
Immediate vocal cold open at 0 seconds, skip intro, start rapping on beat one. Solo sharp youthful male tenor, cold metallic edge, crisp staccato bilingual rap delivery, raw natural dry close-mic vocal. 94 BPM dark steampunk industrial boom-bap hip-hop. Cold Baroque harpsichord riff, high-voltage analog synth pulse, punchy boom-bap drums, deep gritty sub-bass, sharp DJ scratch.
```

### Pass 2 Style Box（爱迪生）
```text
Immediate vocal entry at 0 seconds, no intro gap. Solo deep gravelly older male bass-baritone, low smoky cigar rasp, heavy chest voice, arrogant laid-back bilingual boom-bap rap bounce, raw natural dry close-mic vocal. 94 BPM dark steampunk industrial boom-bap hip-hop. Cold Baroque harpsichord riff, low brass stabs, punchy boom-bap drums, deep gritty sub-bass, crisp final vinyl scratch stop.
```

### 定稿完整双语唱词（16 句 + 16 句）
```text
[Verse 1 - Immediate cold-open rap, sharp youthful male tenor, crisp staccato flow]
一八八四踏上曼哈顿的旧水泥，
修好你的电机，转头赖掉五万的生意！(Pay up!)
一句 American humor，暴露黑心的算计，
雇群门徒替你署名，疯狂收割着专利！
你的破烂 D.C.，跑不出一英里就没力，
引爆尼亚加拉，让你见识真 electricity！(A.C.!)
赢不了技术，你就上演肮脏的把戏，
当众电死大象，还拿交流电去造电椅！(Shame!)
You worship the money，把科学当成敛财机器，
I set the current free，亲手撕碎千万专利契！
你靠 G.E. 垄断铜线，数着带血的金币，
我建高塔引落雷霆，替人类破译天机！
如今全球电网六十赫兹，全是我的呼吸，
磁场单位刻我姓氏，满街电车挂我旗！
满脑算盘的账房，哪配称发明大帝？
Keep your dirty pennies, Thomas, 我才代表 history！(Facts!)

[Short Turntable Scratch]

[Verse 2 - Immediate vocal entry, deep gravelly older bass-baritone rap, heavy bounce]
Welcome to Wall Street，天真东欧穷小丑！(Ha!)
没签白纸黑字，凭嘴就想讨五万报酬？
这不叫黑心算计，这叫商业规则的 show，
光靠脑子空想，连顿热饭都吃不到口！
笑我雇佣门徒？老子握紧资本的咽喉，
留声机到电影，全人类替我买单低头！(Cash!)
撕碎千万合同装清高，真是年度大 joke，
转头欠着旅馆房租，夹着尾巴往外走！
No profit, no power，没钱谁替你铺电缆沟？
I run the market flow，连摩根财团都握我的手！
你那沃登高塔，摩根断粮立刻变废铁收，
晚年躲进破房间，对着白鸽谈情像梦游！(Crazy!)
One percent 靠灵感，九十九靠我资本运筹，
只要全球电表在转，钞票就往我兜里流！(Cash!)
连你头顶这盏舞台灯，都归我专利所有，
Lights out, little genius, 我才是科技界的 C.E.O.！(Pay me!)

[Short Outro - Single vinyl scratch hit and sudden stop]
[End]
```
