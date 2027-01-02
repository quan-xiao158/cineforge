---
name: suno-song-workflow
description: Guide end-to-end AI songwriting on Suno using the 5-step anti-pitfall creation order (Rhythm Grid -> 3-Piece Arrangement -> BPM-Locked Lyrics -> Coupled First Pass -> Millisecond-Aligned Surgical Edits) and reference-audio DNA extraction. Use whenever starting a new song from scratch, brainstorming how to compose or describe music/instruments, or turning a reference audio file or Douyin link into a similar-style original track.
---
# Suno Golden Songwriting Workflow (`suno-song-workflow`)

Direct a song from a rough idea, visual scene, or reference audio into a finished Suno track without falling into the classic AI music traps: never generate an instrumental beat first when the end goal is a vocal song (causes mid-range clashes and syllable cramming), never write free-form lyrics before locking BPM and per-line syllable budgets, and never blind-reroll a great vocal take just because its intro or outro instrumental is too long. Pair with `suno-music` for tag compilation, MCP execution, and `-14 LUFS` mastering, and with `gufeng-lyrics` for classical Chinese Gufeng lyrics.

## When to Use

- The user wants to create, plan, or compose a new song (vocal or instrumental) from a story, video scene, mood, or rough concept.
- The user provides a reference audio file, video clip, or Douyin share link and asks for a track in a similar style or groove without plagiarizing it.
- The user describes music in plain language and wants structured direction before spending Suno credits.
- A generated Suno take has a great vocal/beat with minor lyric flaws, mid-verse bilingual timbre drift, or overly long intro/transition/outro instrumentals that need lossless surgical fixing.

## Intake Triage: Reference Audio vs. Plain-Language Brief

### Route A: Third-Party Reference Song or Douyin Link (Acoustic DNA Extraction + Brand Differentiation)

Never upload third-party copyrighted tracks to Suno (`upload_consent_required` / melody cloning). Extract structural & acoustic DNA locally, borrow only the underlying groove/rhyme mechanics, and replace surface signatures so the user builds an original recognizable brand:

1. **Fetch & Proxy (Context Hygiene)**:
   - In `cineforge`, extract Douyin audio via `uv run --no-sync python -m cineforge.workflows.douyin_downloader "<link>" -m audio`.
   - Never load raw `.wav` or `.mp4` directly into main agent context; transcode a `64kbps` mono MP3 proxy (`cineforge.workflows.media_proxy audio`) for analysis.
2. **Extract 6-Point Acoustic DNA & Differentiate**:
   - Measured BPM pocket & per-line syllable density.
   - Rhyme-switch & rebuttal mechanics (e.g. end-to-end single rhyme per round, switching vowel family on character switch, direct point-by-point rebuttal).
   - **Differentiation Mandate**: Swap out the reference's surface instrument clichés (e.g. replace overused `erhu + guzheng + Woah choir` with an original 3-piece signature such as `Cold Baroque harpsichord + analog electric synth + 94 BPM industrial boom-bap & DJ scratch`) and ban copying the reference's punchline sentence templates (`"你……再大，也大不过……"`).

### Route B: User's Own Demo, MIDI, or Free-Plan Prototype Upgrade (`Cover`)

When the user owns the audio—including upgrading an approved Free-plan `v6-mini` prototype onto flagship `v6.1` after subscribing to Pro/Premier (since Suno has **no fixed seed** and re-running identical prompts yields a different song):

- Upgrade fidelity while locking the existing melody/flow via `audio-covers-create` (`model: "v6.1"`, `max_mode: true`, `controls: { variety: 0, audio_influence: 0.80, style_influence: 0.70 }`, passing full `lyrics` explicitly).
- Or export the exact approved Free-plan library track directly after subscribing: under Suno's Sept-Dec 2026 download licensing policy, spending `1` paid Pro/Premier download credit on an original Free-plan library track unlocks `48 kHz WAV` export + commercial use rights without regenerating.

### Route C: Plain-Language Brief (4-Anchor Translation)

Translate plain-language cues across 4 anchors with sensible defaults:
1. **Scene & Hook Pacing** -> full song (`10-15s` intro) vs. Douyin short-video hook (`<= 4.5s` cold open, zero `[Intro]` tag).
2. **Body Groove / Speed Feel** -> exact BPM (`72-80 BPM` ballad; `90-98 BPM` crisp Boom-Bap pocket; `140-156 BPM` half-time heavy beat).
3. **3-Piece Instrumentation Rule** -> at most **1 Soul Lead + 1 Rhythm/Bass Foundation + 1 Transition/Climax Accent** (plus bare-noun `Exclude Styles` on Pro/Premier).
4. **Vocal Persona** -> concrete physical pitch register + audible grain (`sharp youthful male tenor, cold metallic staccato` vs. `deep gravelly older male bass-baritone, smoky cigar rasp`).

## The 5-Step Songwriting Execution Loop

### Step 1: Lock Rhythm Foundation, Hook Intro Budget & Structure

Pin down **Target BPM**, **Intro Hook Window**, **Round Architecture**, and **Per-Line Syllable Cap** before writing lyrics:

- **Short-Video / Douyin Hook Rule (`<= 4.5s` vocal entry)**: Never put `[Intro]` or `[Short Instrumental Intro]` on a short-video track (even `[Short Instrumental Intro]` averages `15-20s` / 8 bars). Omit intro tags completely, put `Immediate vocal cold open at 0 seconds, skip intro` at the start of Style Box, and open Lyrics Box directly with `[Verse 1 - Immediate vocal entry at 0s, ...]`.
- **Same-Gender 2-Person Battle Structure Rule**: Suno cannot alternate two same-gender voices every 2-4 bars inside a single generation/extension pass (collapses into one singer's voice). Default short-video same-gender battles to a **Tight 2-Round Solo-Per-Pass Structure** (`Round 1 Solo Character A, 16 bars` -> `Round 2 Solo Character B, 16 bars`, ~`1:30-1:40` total); if rapid 1-to-2-bar climax cross-cuts are mandatory, plan two solo tracks cross-cut on bar lines in FFmpeg.
- **Per-Line Syllable Caps**: Ballad/Gufeng `7-13` chars; `90-100 BPM` Boom-Bap `12-16` syllables (Chinese or bilingual mix); `135-156 BPM` Trap `8-12` syllables.

### Step 2: Build the 3-Piece Arrangement Skeleton & Present Blueprint

Present the **Song Blueprint Card** (BPM, Hook Intro Target, 3-Piece Instrument Roles, Polarized Vocal Personas, and Plan-Aware Settings—noting Free tier omits `negative_style` while locking `controls.variety: 0`).

### Step 3: Write Grid-Locked Lyrics & Pre-Flight Phonetics / Code-Switching

Draft lyrics strictly inside Step 1's syllable grid:

- **English Bracket Headers & Clean Parentheses**: Canonical English `[Section - 1-3 word cue]` headers only; put only actually sung ad-libs in `(...)`; zero mid-verse blank lines inside one singer's verse.
- **Bilingual Cross-Language Rhyme & Anti-Drift Rule**: Match cross-language vowels (e.g. `/i/`: `-i` + `A.C./free/electricity/history`; `/oʊ/`: `-ou` + `show/joke/flow/C.E.O.`), dot-separate acronyms (`D.C.`, `G.E.`, `C.E.O.`), and **start lines with Mandarin words** while embedding English punchwords mid/end-line—avoiding consecutive full-English line openings (`You worship the money...`) that shift `v6-mini` / non-`Max Mode` vocals into an American-accented voice mid-verse.
- **Polyphone & Artist-Tag Collision Scrub**: Replace ambiguous Mandarin polyphones (`铜臭`), spell out all numbers, and avoid English slang colliding with underground producer/rapper names (`Fifty grand` -> `(Pay up!)`, `Cash out` -> `(Pay me!)`).

### Step 4: Coupled Generation & Millisecond-Verified Free Audition

Obtain explicit user credit approval, generate with `controls: { variety: 0 }`, and wait for `until: "complete"`:

- **Verify Timestamps with `audio-lyrics-alignment` (`0` credits)**: Always inspect exact word start/end milliseconds via `audio-lyrics-alignment` and bar downbeats via `audio-analysis` (`0` credits). Use `audio-listen` only for qualitative timbre/groove impressions (never trust `audio-listen` for exact timestamps).
- **Audition for Free**: Share both browser `song_url` links (`0` download credits) and judge takes by vocal charisma and beat pocket—never discard a killer performance just because its intro or outro instrumental ran long!

### Step 5: Lock the Keeper & Apply Surgical Edits (Zero Blind Re-Rolls)

| What Needs Fixing on the Keeper | Surgical Action (Preserves the Beloved Vocal & Beat) |
| :--- | :--- |
| **Intro (`9-10s`), mid-transition, or outro tail (`20s+`) is too long** | **0-Credit Lossless Server-Side Trim**: Measure exact word bounds (`audio-lyrics-alignment`) and downbeat `bar_position` (`audio-analysis`), then call `audio-create` in Simple mode (`reference_audio_ids: [clip_id]`, `description: "In <Exact Title>, cut the first 5.3 seconds ... and cut out the trailing instrumental outro after 98.51 seconds right after '<last word>'. Keep all the vocals, performance, and beat ... exactly as they are."`, omitting `lyrics`/`style`/`duration`/`instrumental`). Slices waveform losslessly on Suno for **`0` credits**! |
| **Same-gender 2-person Battle Round 2** | Run `audio-extensions-create` from Rapper A's trimmed clip with Rapper B's contrasting **solo** physical register Style Box (`controls: { variety: 0 }`), stitch for **`0` credits** via `audio-full-song`, and run a 0-credit outro trim if the tail runs long. |
| **1 to 3 mispronounced words or mid-verse English drift lines** | Patch locally (`<= 5` spots max) via `audio-create(reference_audio_ids: [clip_id], description: "In <Exact Title>, change '...' to '...'")` (`10` credits), or re-extend from the exact clean pre-drift word timestamp. |
| **Upgrade Free `v6-mini` keeper to flagship `v6.1` / Export Master** | On Pro/Premier, either `audio-download(confirm: true)` (`1` download credit) to export the exact keeper as `48 kHz WAV` with commercial rights, or `audio-covers-create` (`model: "v6.1"`, `max_mode: true`, `audio_influence: 0.80`, explicit `lyrics`) for higher fidelity -> FFmpeg `-14.0 LUFS / -1.0 dBTP` -> `cineforge asset-ingest`. |
