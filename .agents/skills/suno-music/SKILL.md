---
name: suno-music
description: Engineer Suno v6.1 and v6.1-wild music prompts, format tagged lyrics, and orchestrate Suno MCP generation, millisecond alignment, lossless trimming, stem splitting, beat analysis, and -14 LUFS mastering. Use whenever creating, refining, auditing, or generating instrumental BGM/film scores, Chinese Gufeng/opera songs, Mandarin/bilingual hip-hop/rap, or dual-vocal rap battles for Suno.
---
# Suno Music Production (`suno-music`)

End-to-end Suno v6.1 / v6.1-wild prompt engineering, lyric formatting, MCP generation, millisecond word-aligned lossless trimming, dual-wallet credit protection, and audio post-production tailored for film/short-drama scores, Chinese Gufeng/opera vocals, and Mandarin/bilingual rap battles.

## When to Use

- Designing or auditing Suno Style Box, Exclude Styles, Generation Settings, and tagged Lyrics Box packages.
- Producing pure instrumental BGM, beat-cut rhythms, or dialogue-friendly scores for short dramas and animations.
- Adapting Chinese Gufeng / traditional opera lyrics (including `gufeng-lyrics` outputs) into Suno-ready vocal tracks.
- Writing or formatting Mandarin / Mandarin-English bilingual rap, ad-lib callouts, and 2-person rap battles without vocal bleed or mid-verse timbre drift.
- Calling the official Suno MCP server (`https://api.suno.com/mcp`) to generate, align word timestamps, trim intros/outros losslessly, extend, cover, split stems, extract beat grids, or download approved masters.

## Core Iron Rules (Suno v6.1 / v6.1-wild / v6-mini)

1. **Always lock `Variety: Off` (`controls.variety: 0`) on engineered prompts**: Above `Off`, Suno rewrites and diverges your Style Box server-side before the model sees it. `controls: { variety: 0 }` is free on all signed-in Suno plans (including Free `v6-mini`).
2. **Work in Custom / Advanced Mode with English control tags**: Write Style Box descriptors and `[Section - Cue]` structure tags in English even when sung lyrics are Chinese. Non-standard Chinese section tags such as `[第一段说唱]` risk being ignored or sung aloud.
3. **Never put stage directions in parentheses `(...)`**: Suno sings everything in the Lyrics Box except `[Square Bracket]` metatags. Parentheses like `(上麦!)` or `(Pay up!)` render as sung backing ad-libs; put non-sung arrangement cues strictly inside square brackets (`[Percussion Break]`).
4. **Use dedicated `Exclude Styles` (`negative_style`) with bare nouns on Pro/Premier**: Suno v6 ignores inline `no drums` inside the Style Box. Put 2 to 6 bare terms (`erhu`, `guzheng`, `choir`, `unison vocals`, `heavy autotune`, `mumble rap`) into `negative_style` on paid plans. **Free-plan exception**: Free accounts (`v6-mini`) return `403 feature_not_on_plan` if `negative_style`, `max_mode`, `vocal_gender`, or fractional sliders are sent—omit them on Free and reinforce `Solo ... raw natural dry close-mic vocal` positively in `style`.
5. **Never put real artist, band, or producer-tag names in prompts or ad-libs**: Suno blocks artist names and slang phrases colliding with underground rapper/producer names (e.g. `Fifty grand` or `Cash out`, auto-refunding credits on error). Use safe action verbs (`(Pay up!)`, `(Pay me!)`, `(Facts!)`) and concrete sonic traits.
6. **Protect monthly Download Credits (`download_credits_remaining`)**: Song credits (`10` per call; `20` with Max Mode) are separate from monthly download allowances (Pro `20/month`, Premier `60/month`; Premier Studio `.WAV` exports are uncapped). Audition takes for free via browser `song_url` first, use 0-credit `audio-lyrics-alignment` + `audio-analysis` for exact timing checks, and download `.WAV` only after the user approves a final master.
7. **Human approval gate**: Always present the compiled Generation Settings, Style Box, Exclude Styles, Lyrics Box, and estimated credit cost to the user and wait for explicit go-ahead before calling any credit-spending MCP generation or download tool.

## Step-by-Step Production Workflow

### Step 1: Pick Model & Generation Settings

Select the model and parameters before writing the prompt (full slider interaction matrix in [references/tags-and-sliders.md](references/tags-and-sliders.md)):

| Parameter | Default Rule | Why / Plan Escape Hatch |
| :--- | :--- | :--- |
| **Model** | `v6.1` (Pro/Premier) / `v6-mini` (Free) | `v6.1` fixes mid-to-late-song muffling, sharpens multilingual diction, and obeys `[bracket]` cues tightly. Use `v6.1-wild` for bold melodic/arrangement exploration. Free accounts only allow `v6-mini` (prototype cheaply on Free, then download or `Cover` onto `v6.1` after subscribing—Suno has no fixed seed, so never regenerate from scratch expecting the same melody). |
| **Variety** | `Off` (`0`) | Preserves Style Box verbatim on both Free and Paid plans. |
| **Max Mode** | `On` over 2:00, Covers, Voices, Bilingual Rap (Pro+) | Costs 2x song credits (`20`), prevents late-track muffling and mid-verse vocal identity drift. Omit on Free (`403`). |
| **Duration** | `Auto` (shape via line count + 0-credit trim) | Custom Duration (`15-360s`) hard-cuts audio abruptly. Let sections breathe naturally, then trim intros/outros losslessly for `0` credits via `reference_audio_ids` (see Step 5). |
| **Sliders** | `Weirdness: 0.20-0.40`, `Style Influence: 0.55-0.75` (Pro+) | Paid plans only (`403` on Free). Keep `Audio Influence` at `0.75-0.85` when attaching a saved `Voice` or faithful `v6.1` Cover upgrade. |

### Step 2: Compile the Style Box (`<= 1000` chars, ~6-10 distinct descriptors)

Collapse synonyms and follow genre-specific ordering:

- **Vocal tracks (Vocals FIRST)**: `[Cold-open directive if short-video]. [Solo/Dual + gender + concrete register + audible grain/delivery]. [Primary genre + BPM + density]. [3-piece instrument hierarchy]. [1-2 mix/space notes].`
  - Concrete register/grain beats vague emotion words: write `Solo sharp youthful male tenor, cold metallic edge, crisp staccato rap delivery` or `Solo deep gravelly older male bass-baritone, low smoky cigar rasp`.
  - When a saved Suno `Voice` (`voice_id`) is attached, omit gender and vocal-register adjectives from the Style Box.
- **Pure Instrumental / BGM (`instrumental: true`)**: `[Primary genre + scale/mode + BPM + density]. [2-3 upfront lead & rhythm instruments]. [Dynamic arc + mixing headroom].`
- **Traditional Chinese vs. Western Classical Hip-Hop Lexicon**: Anchor Chinese Gufeng with `Chinese pentatonic scale` + specific instruments (`rapid 16th-note plucked pipa`, `piercing suona horn lead`, `booming Chinese war drums (dagu)`), or stand out from Gufeng crowds with Western Baroque/Steampunk Hip-Hop (`Cold Baroque harpsichord riff`, `high-voltage analog synth pulse`, `punchy boom-bap drums`, `turntable DJ scratches`).

### Step 3: Format Lyrics & Genre-Specific Section Architecture

Every section uses an English `[Section - 1-3 word cue]` tag and closes with `[End]` or `[Fade Out]`:

- **Intro Length Control (Critical for Douyin / Short Video)**:
  - Even `[Short Instrumental Intro]` often renders **4 to 8 bars (`10-20s`)** of pure instrumental before vocals enter.
  - For **Douyin / short-video hooks requiring `<= 4s` vocal entry**: omit `[Intro]` / `[Short Instrumental Intro]` tags completely, lead Style Box with `Immediate vocal cold open at 0 seconds, skip intro, start rapping on beat one`, and open Lyrics Box directly with `[Verse 1 - Immediate vocal entry at 0s, ...]`. If Suno still pads 4 bars (`~9.5s`), slice off the first 2 bars on an exact downbeat for `0` credits (Step 5).

#### Mode A: Pure Instrumental / Beat-Cut BGM

Set `instrumental: true` and guide multi-act cinematic arcs using structure-only tags (`[Short Instrumental Intro]`, `[Main Theme]`, `[Breakdown]`, `[Drop]`, `[Outro]`, `[End]`) with zero sung text underneath.

#### Mode B: Chinese Gufeng & Peking Opera Fusion (Pairing with `gufeng-lyrics`)

Keep verses narrative and restrained (`7-13` Chinese characters per line). Trigger Peking Opera (`戏腔`) shifts explicitly on the chorus/bridge tag (`[Chorus - High Peking Opera Dan falsetto, soaring dramatic belt, heavy dagu drums]`).

#### Mode C: Mandarin / Bilingual Rap & Two-Person Rap Battles

1. **Line density & breath control**:
   - `90-100 BPM` (Boom Bap): **10-16 syllables** per line (`12-15` Chinese chars or mixed bilingual equivalent).
   - `135-156 BPM` (Trap / Drill half-time): **8-12 syllables** per line.
   - Zero blank lines inside a single rapper's continuous verse; use blank lines strictly at section boundaries or rapper switches.
2. **Bilingual Cross-Language Rhymes & Anti-Drift Rule**:
   - Pair cross-language vowel families for punchy bilingual rhymes (e.g. bright `/i/`: Mandarin `-i` + English `A.C. / free / money / electricity / history`; dark `/oʊ/`: Mandarin `-ou` + English `show / joke / flow / C.E.O.`).
   - **Prevent Mid-Verse Code-Switching Vocal Drift**: Starting consecutive lines with full English clauses (`You worship the money...`) on `v6-mini` or without `Max Mode` can cause Suno's multilingual decoder to switch mid-verse into an American-accented rapper voice. Anchor vocal identity by **starting lines with Mandarin characters** and placing English punchwords/rhymes mid-line or line-end (or enable `v6.1` + `Max Mode`).
3. **Two-Rapper / Same-Gender Battle Anti-Bleed Protocol (Hard Rule)**:
   - **Never put rapid 2-to-4-bar switches between two same-gender voices inside a single `Create` or `Extend` call**: Suno's decoder locks onto one voice per generation pass and sings both parts with the same timbre.
   - **Proven 2-Round Solo-Per-Pass Relay (Best for `1:30-1:45` Short-Video Battles)**:
     1. **Pass 1 (`audio-create`)**: Generate Rapper A's 16-bar round **alone** (`Solo sharp youthful male tenor...`). Trim intro/tail to exact bar downbeats if needed (`0` credits).
     2. **Pass 2 (`audio-extensions-create`)**: Extend from `continue_at` right after Rapper A's scratch break (`Solo deep gravelly older male bass-baritone...`, 16-bar rebuttal + `[Short Outro - Single vinyl scratch hit and sudden stop]` + `[End]`).
     3. **Stitch & Trim (`0` credits)**: Join via `audio-full-song`, inspect exact word timestamps via `audio-lyrics-alignment`, and trim trailing instrumental tails via 0-credit lossless `reference_audio_ids` slicing. *(If rapid 1-to-2-bar back-and-forth cuts are required in a climax, generate separate solo tracks on the same BPM beat and cross-cut on bar lines in FFmpeg; never apply Seed-VC over fast rap.)*

### Step 4: Pre-Generation Lyric & Pronunciation Audit

Run before presenting any vocal prompt package (full checklist in [references/mcp-and-qc-playbook.md](references/mcp-and-qc-playbook.md)):

- **Mandarin polyphones & rare characters**: Replace ambiguous polyphones (`铜臭`, `行`, `重`, `咽`) in the Suno payload with unambiguous phrasing or same-tone homophones.
- **Numbers, acronyms & producer-tag blocklist**: Spell out all numbers (`一八八四`, `六十赫兹`, `One percent`), dot-separate spelled acronyms (`A.C.`, `D.C.`, `G.E.`, `C.E.O.`), and scrub English slang matching producer/rapper names (`Fifty grand`, `Cash out`).
- **Anti-Plagiarism & Anti-Slop**: When adapting a reference battle track, borrow only BPM pocket and rhyme-switch mechanics—never copy its instrument trio, sentence templates (`"再大，也大不过..."`), or clichés.

### Step 5: Execute via Suno MCP, Align Timestamps, Trim Losslessly & Master

Follow exact schemas in [references/mcp-and-qc-playbook.md](references/mcp-and-qc-playbook.md):

1. **Preflight & Quote**: Check `account-usage`, adapt payload to plan tier (omit `negative_style` on Free), and obtain explicit user approval for song credits. Parse `tools/call` `content[]` blocks individually (`content[0].text` JSON vs `content[1].text` helper note).
2. **Exact Millisecond Timing Verification (`0` credits)**: Use **`audio-lyrics-alignment`** (`words[].start_s / end_s`) + **`audio-analysis`** (`bpm`, `sections`, `beats[].bar_position`) for all timing measurements. Use `audio-listen` only for qualitative vocal-timbre/groove impressions—never trust `audio-listen` for word timestamps.
3. **0-Credit Lossless Server-Side Intro / Mid / Outro Trimming**: When a keeper take has a great voice/beat with an overly long intro (`9.7s` instead of `4.4s`), mid-transition, or outro tail (`22s` instead of `2s`), slice it losslessly in-place on Suno for **`0` song credits** by calling `audio-create` in Simple mode (`reference_audio_ids: [clip_id]`, `description: "In <Exact Title>, cut the first 5.3 seconds ... and cut out the trailing instrumental outro after 98.51 seconds ... Keep all the vocals, performance, and beat ... exactly as they are."`, omitting `lyrics`, `style`, `duration`, and `instrumental`, and matching `bar_position` on mid-cuts).
4. **Upgrade, Download & `-14 LUFS` Ingest**: Songs created on Free stay in Library; once subscribed to Pro/Premier, either spend `1` paid download credit (`audio-download(confirm: true)`) to export `48 kHz WAV` with commercial rights, or upgrade audio fidelity onto `v6.1` (`audio-covers-create` with `max_mode: true`, `controls: { variety: 0, audio_influence: 0.80 }`, passing full `lyrics` explicitly). Normalize masters to `-14.0 LUFS / -1.0 dBTP` via FFmpeg `loudnorm` and archive via `cineforge asset-ingest`.
