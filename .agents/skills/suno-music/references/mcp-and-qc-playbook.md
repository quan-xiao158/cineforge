# Suno Official MCP Playbook, Pre-Gen QC & Mastering Reference

Operational contract for Official Suno MCP (`https://api.suno.com/mcp`, 64 tools), pre-generation lyric/phonetic gates, 0-credit millisecond alignment & lossless server-side splicing, Free-to-Pro commercial upgrade rules, and `-14 LUFS` mastering.

## 1. Official Suno MCP Setup, Plan Gating & JSON-RPC Parsing

- **Endpoint**: `https://api.suno.com/mcp` (OAuth browser sign-in via `mcp-remote`, zero static API key).
  - In `cineforge`, `.agents/run_suno_mcp.sh` stores OAuth tokens in gitignored `.agents/.mcp-auth` (`MCP_REMOTE_CONFIG_DIR`) so CLI, Antigravity, and sandboxed desktop agents share auth seamlessly.
- **Multi-Block `content[]` Parsing Rule (Critical for Custom MCP Scripts)**:
  - Official Suno MCP `tools/call` responses often return **two** `text` items inside `result.content`: `content[0].text` contains the raw JSON object (`{"clip_ids":[...]}`), while `content[1].text` contains human helper prose (`"This made 2 songs, one per id..."`). Always try `JSON.parse` on each `content[i].text` individually instead of `texts.join("\n")` before parsing.
- **Free Plan (`v6-mini`) vs. Paid Plan (`v6.1` / `v6.1-wild`) Parameter Gating**:
  - **Works on ALL signed-in plans (including Free)**: `controls: { variety: 0 }`, `audio-lyrics-alignment` (`0` credits), `audio-analysis` (`0` credits), `audio-listen` / `audio-listen-wait` (`0` credits), `audio-full-song` (`0` credits), `audio-extensions-create` (`10` credits), `reference_audio_ids` lossless time-range trims (`0` credits), `audio-edit`, `audio-like`, `workspaces-*`, and `voices-*`.
  - **Paid Plans ONLY (`403 feature_not_on_plan` on Free)**: `negative_style`, `max_mode`, `vocal_gender`, and fractional sliders (`controls.style_influence`, `controls.weirdness`, `controls.audio_influence`). On Free, omit `negative_style` and reinforce dry single-voice constraints positively in `style` (`Solo ... raw natural dry close-mic vocal`).

## 2. Core MCP Tool Workflows & Credit Economics

| Operation | MCP Tool(s) | Measured Cost | Key Engineering Rules |
| :--- | :--- | :--- | :--- |
| **Create Track (2 takes)** | `audio-create` -> `audio-wait(until: "complete")` | `10` song credits (`20` with `max_mode: true`), `0` download credits | Always pass `controls: { variety: 0 }`, lowercase `model`, and a fresh UUID `idempotency_key`. Pass `until: "complete"` to `audio-wait` (`"playable"` returns while still streaming). Moderation / artist-tag rejections (`status: "error"`) auto-refund the `10` credits. |
| **Millisecond Word Alignment** | `audio-lyrics-alignment` | **`0` credits** | **Primary source of truth for vocal timestamps.** Poll every 3-4s until `status === "complete"`. Returns `words[]` with exact `start_s`, `end_s`, `word`, and `p_align`—use this (never `audio-listen`) to measure exact intro length, verse end, transition gaps, and karaoke/InfiniteTalk cut points. |
| **Beat Grid & Section Map** | `audio-analysis` | **`0` credits** | Poll until `status === "complete"`. Returns measured `bpm`, `key`, `time_signature`, `sections[]`, and every beat's `{ time_s, bar_position }` (`1..4`). Match `bar_position` across cuts so drum phase never jumps. |
| **0-Credit Lossless Server-Side Intro / Mid / Outro Trim** | `audio-create` (`reference_audio_ids: [clip_id]`, `description`) | **`0` song credits** (pure time-slice) | Name the exact source song `title` in `description` (never put IDs/URLs in `description`) and send **Simple mode only** (omit `lyrics`, `style`, `duration`, `instrumental`, `vocal_gender`). Example: `"In <Exact Title>, cut the first 5.3 seconds of the opening instrumental intro so the song starts on the 5.3-second bar downbeat, and cut out the trailing instrumental outro after 98.51 seconds right after 'C.E.O.! (Pay me!)'. Keep all the vocals, performance, and beat between 5.3 seconds and 98.51 seconds exactly as they are."` Slices waveform losslessly without re-singing! |
| **Local Lyric Patch (`<= 5` spots)** | `audio-create` (`reference_audio_ids: [clip_id]`, `description`) | `10` song credits | `"In <Exact Title>, change '...' to '...' and keep everything else as it is."` Keep edits `<= 5` places or Suno re-sings the entire song as a cover. |
| **Sequential Extend / 2-Round Rap Battle Relay** | `audio-extensions-create` -> `audio-full-song` | `10` song credits + **`0` to join** | Enforce **One Solo Singer Per Pass** on same-gender battles. Measure Rapper A's exact `last_word.end_s` via `audio-lyrics-alignment`, extend with Rapper B's contrasting solo register + `controls: { variety: 0 }`, join via `audio-full-song` (`0` credits), then trim trailing outro tail losslessly (`0` credits). |
| **Qualitative Vibe Check** | `audio-listen` -> `audio-listen-wait` | **`0` credits** | Use strictly for qualitative checks (timbre contrast, groove feel, pronunciation intelligibility). Never rely on `audio-listen` for second/millisecond timestamps (can hallucinate `0.5s` when actual onset is `9.7s`). |
| **Free-to-Pro Upgrade (`v6.1` Cover) or Saved Voice** | `audio-covers-create` / `voices-list` | `10` song credits (`20` with `max_mode: true`) | Suno has **no fixed seed** (re-running identical prompts yields a totally different song). To upgrade a Free `v6-mini` keeper onto `v6.1` while preserving its melody/flow, call `audio-covers-create` with `model: "v6.1"`, `max_mode: true`, `controls: { variety: 0, audio_influence: 0.80, style_influence: 0.70 }`, `negative_style`, and **explicit full `lyrics`** (omitting `lyrics` produces an instrumental cover). |
| **Download Master WAV & Commercial Licensing** | `audio-download` | `0` song credits, **`1` download credit** (first download only) | Under Suno's Sept-Dec 2026 download licensing rules, original songs prototyped on the Free plan remain in Library and qualify for commercial use rights when downloaded using a paid Pro/Premier download credit (`confirm: true` -> `16-bit / 48 kHz` stereo WAV). Re-downloads and stem downloads of an unlocked clip cost `0` additional download credits. |
| **Stem Separation** | `audio-stems-create` -> `audio-stems-retrieve` | `10` song credits (`two`) or `50` (`twelve`) | Use `two` (`vocals` + `instrumental`) for clean `InfiniteTalk` lip-sync dry vocal drivers; for `twelve`, import only one rendered take (takes 1 and 2 do not sum cleanly). |

## 3. Pre-Generation Lyric & Phonetic Gate (7-Point Check)

1. **Intro Tag vs. Short-Video Cold Open**: For Douyin / short-video tracks needing vocals within `<= 4s`, omit `[Intro]` and `[Short Instrumental Intro]` (which still generate `10-20s` / 4-8 bars) and start directly with `[Verse 1 - Immediate vocal entry at 0s, ...]` + `Immediate vocal cold open at 0 seconds, skip intro` in `style`.
2. **Tag & Parenthesis Hygiene**: English `[Section - Cue]` tags only (`<= 3` cues); close with `[End]`; put only actually sung ad-libs inside `(...)`.
3. **Line Density & Blank-Line Discipline**: `90-100 BPM` Boom Bap `12-16` syllables/line; `135-156 BPM` Trap `8-12` syllables/line; zero blank lines inside one singer's continuous verse.
4. **Bilingual Code-Switching Anti-Drift**: In Mandarin + English rap, start lines with **Mandarin characters** and place English punchwords/rhymes mid-line or line-end. Consecutive full-English line openings (`You worship the money...`) can shift `v6-mini` / non-`Max Mode` vocals into a different American-accented voice mid-verse.
5. **Mandarin Polyphones**: Replace ambiguous polyphones (`铜臭`, `行`, `重`, `宿`) with unambiguous words or exact-tone common homophones in the Suno payload.
6. **Numbers, Acronyms & Producer-Tag Blocklist**: Spell out all numbers (`一八八四`, `六十赫兹`, `One percent`), dot-separate spelled acronyms (`A.C.`, `D.C.`, `G.E.`, `C.E.O.`), and avoid English slang matching artist/producer names (`Fifty grand` -> `(Pay up!)`, `Cash out` -> `(Pay me!)`).
7. **Anti-Plagiarism & Anti-Slop**: Strip generic AI clichés and never copy a reference track's instrument trio or punchline sentence templates.

## 4. Local Post-Production, Mastering & CineForge Hygiene

1. **Context Hygiene (`cineforge`)**: Never load raw `.wav` or `.mp4` files directly into main agent context; transcode a `64kbps` mono MP3 proxy via `uv run --no-sync python -m cineforge.workflows.media_proxy audio <keeper.wav> -o <scratch/qc.mp3>`.
2. **Loudness Mastering (`-14.0 LUFS / -1.0 dBTP`)**:
   ```bash
   ffmpeg -y -hide_banner -i keeper_raw.wav -af loudnorm=I=-14:TP=-1.0:LRA=11 -ar 48000 -c:a pcm_s16le keeper_master_14lufs.wav
   ```
3. **Asset Catalog Ingest (`cineforge`)**:
   ```bash
   uv run --no-sync cineforge asset-ingest <keeper_master_14lufs.wav> --kind audio --provider suno --model v6.1
   ```
