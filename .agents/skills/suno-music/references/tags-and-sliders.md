# Suno v6.1 Tags, Chinese/Western Lexicon & Creative Sliders Reference

Distilled from community-tested Suno v6 / v6.1 manuals and live Official Suno MCP production benchmarks for Chinese Gufeng, Peking Opera, Western Classical/Steampunk Hip-Hop, Mandarin/Bilingual Rap Battles, and Cinematic BGM.

## 1. Instrument, Vocal & Rap Flow English Tag Lexicon

Suno parses concise English acoustic descriptors in the Style Box and `[Section - Cue]` headers with higher precision than Chinese prose. Follow the **3-Piece Rule** (`1 Soul Lead + 1 Rhythm/Bass Foundation + 1 Transition/Climax Accent`) so mid-range frequencies stay uncluttered for vocals.

### Traditional Chinese Instruments (Pick 1-2 lead roles, never dump all at once)

| Instrument | High-Signal English Descriptors | Best Musical Role |
| :--- | :--- | :--- |
| **古筝 (Guzheng)** | `flowing guzheng arpeggios`, `plucked guzheng harmonics`, `pentatonic guzheng motif` | Gentle intro, Jiangnan rain, lyrical ostinato |
| **琵琶 (Pipa)** | `rapid 16th-note plucked pipa`, `percussive pipa tremolo (lunzhi)`, `sharp pipa riff` | Wuxia battle tension, fast rhythmic drive |
| **唢呐 (Suona)** | `piercing suona horn lead`, `commanding suona blast`, `soaring folk suona` | Climax drop, epic war/celebration hook |
| **二胡 (Erhu)** | `mournful erhu legato`, `expressive bowed erhu solo`, `weeping erhu melody` | Tragic bridge, emotional aftermath |
| **竹笛 / 箫 (Dizi / Xiao)** | `breathy bamboo dizi flute`, `agile dizi trill`, `deep solitary xiao flute` | Misty intro, lonely night contemplation |
| **古琴 / 扬琴 (Guqin / Yangqin)** | `sparse meditative guqin slide`, `bright hammered yangqin chops` | Minimalist zen outro, rhythmic Guochao chop |
| **中国大鼓 / 锣 (Dagu / Gong)** | `booming Chinese war drums (dagu)`, `crashing bronze gong slam`, `wooden clapper percussion` | Epic trailer pulse, beat-cut downbeat markers |

### Western Classical / Steampunk Hip-Hop Fusion (High-Differentiation Battle Palette)

- **Soul Leads**: `Cold Baroque harpsichord riff`, `dark Gothic pipe organ chords`, `high-voltage analog synth pulse`, `staccato chamber cello ostinato`.
- **Rhythm & Bass**: `94 BPM dark steampunk industrial boom-bap drums`, `punchy boom-bap kick and crisp snare`, `deep gritty sub-bass`, `sliding 808 sub-bass`.
- **Transition Accents**: `turntable DJ scratches`, `low brass stabs`, `crisp final vinyl scratch stop`.

### Vocal Register, Grain & Rap Flow Tags

- **Register (Pitch Anchor)**:
  - Female: `bright soprano`, `mezzo-soprano`, `alto`, `deep contralto` / `low register`.
  - Male: `sharp youthful male tenor` (high-frequency piercing), `baritone` (mid), `deep gravelly older male bass-baritone` (low chest dominance).
- **Audible Grain & Texture**:
  `cold metallic edge`, `crisp`, `glassy`, `velvety`, `smoky cigar rasp`, `gravelly`, `raspy`, `weathered`, `nasal`, `raw chest voice`, `commanding`.
- **Chinese Opera (`戏腔`) Triggers**:
  - Female Dan (`旦角/青衣`): `Peking Opera Dan theatrical falsetto`, `[Chorus - High Peking Opera Dan falsetto belt]`.
  - Male Lao-Sheng (`老生/说书`): `weathered Peking Opera Lao-Sheng chest grit`, `theatrical Chinese storyteller cadence`.
- **Rap Delivery & Vocal Isolation**:
  - Flow: `crisp staccato bilingual rap delivery`, `arrogant laid-back boom-bap bounce`, `hyper-agile double-time flow`, `syncopated triplet flow`.
  - Dry solo booth: `Solo ... raw natural dry close-mic vocal` (essential on Free plan where `negative_style` is unavailable).

## 2. Structure, Intro Length & Effect Bracket Tags

### Intro Timing Behavior (Field-Tested)

- **Full Songs (`10-20s` intro acceptable)**: `[Short Instrumental Intro - ...]` reliably creates a 4-to-8-bar (`10-20s`) musical intro. Never use bare `[Intro]`.
- **Douyin / Short-Video Hooks (`<= 4.5s` vocal entry required)**: Omit `[Intro]` and `[Short Instrumental Intro]` **completely**! Lead Style Box with `Immediate vocal cold open at 0 seconds, skip intro, start rapping on beat one` and start Lyrics Box directly with `[Verse 1 - Immediate vocal entry at 0s, ...]`. If Suno still generates a 4-bar (`~9.5s`) intro on a keeper take, slice off the first 2 bars on Bar 3 Beat 1 (`~5.3s`) for `0` credits using `reference_audio_ids` lossless trimming to land vocal entry right at `~4.4s`.

### Ending & Transition Control

- **Crisp Stop Ending**: `[Short Outro - Single vinyl scratch hit and sudden stop]` followed by `[End]`. If Suno appends extra trailing bars (`15-25s`), measure `last_word.end_s` with `audio-lyrics-alignment` and trim at `last_word.end_s + 2.0s` (snapped to a `bar_position === 1` downbeat) for `0` credits via `reference_audio_ids`.
- **Avoid**: Chinese section names (`[第一段说唱]`), stage directions in `(...)`, or `> 3` descriptors inside a single `[...]` header.

## 3. Creative Sliders & Diagnostic Matrix

`controls.variety: 0` (`Off`) works on all signed-in plans (Free, Pro, Premier). Fractional sliders (`0.00-1.00`) and `negative_style` require Pro/Premier (`403` on Free).

### Starting Ranges by Genre (Pro / Premier)

| Genre / Scenario | Weirdness | Style Influence | Notes |
| :--- | :--- | :--- | :--- |
| **Mandarin / Bilingual Rap Battle** | `0.20 - 0.35` | `0.60 - 0.75` | Pair with `Max Mode: On` to lock vocal identity across English/Mandarin switches. |
| **Gufeng Vocal / Narrative Ballad** | `0.15 - 0.30` | `0.60 - 0.80` | Keeps pentatonic melody singable and prevents Western pop drift. |
| **Heavy War-Drum / Electronic BGM** | `0.20 - 0.45` | `0.65 - 0.85` | Try `v6.1-wild` first if `v6.1` feels too tame. |
| **`v6-mini` -> `v6.1` Cover Upgrade** | *(default)* | `0.65 - 0.75` | Set `Audio Influence: 0.75 - 0.85`, `Variety: 0`, `Max Mode: On`, and pass full `lyrics` explicitly. |

### Troubleshooting Matrix

| Observed Symptom | Root Cause & Verified Fix |
| :--- | :--- |
| **Voice timbre changes mid-verse on a bilingual line** | Consecutive full-English line starts (`You worship the money...`) shifted decoder into English rapper voice space without `Max Mode`. Start lines with Mandarin words and embed English mid/end-line, or upgrade on `v6.1` + `Max Mode: On`. |
| **Act 3 dual-rapper rapid exchange sounds like 1 person** | Single Suno pass cannot switch between two same-gender voices every 2-4 bars. Stick to **1 solo singer per `Create`/`Extend` pass** (2-round solo relay, or cross-cut two solo tracks on bar lines in FFmpeg). |
| **Great voice & beat, intro or outro pure music is too long** | Do NOT blind re-roll! Measure word spans with `audio-lyrics-alignment` + downbeats with `audio-analysis` (`0` credits) and run `audio-create(reference_audio_ids: [id], description: "In <Title>, cut ...")` for **`0`-credit lossless trimming**. |
| **`status: "error"` mentioning producer tag in lyrics** | English slang collided with an artist/producer name (`Fifty grand`, `Cash out`; credits auto-refunded). Replace with safe action ad-libs (`(Pay up!)`, `(Pay me!)`, `(Facts!)`). |
| **`403 feature_not_on_plan` on `negative_style`** | Account is on Free tier (`v6-mini`). Omit `negative_style` (keep `controls: { variety: 0 }`) and put `Solo ... raw natural dry close-mic vocal` in positive `style`. |
