---
name: h3-screenplay-methodology
description: Use when conceiving, writing, reviewing, or auditing multi-shot short-drama screenplays, asset generation prompt handbooks, or MiniMax-H3 storyboards before cloud video rendering, or when checking real generated reference images against scripts for continuity errors and prompt pitfalls.
---

# MiniMax-H3 Short-Drama Screenplay & Anti-Goof Methodology

## Overview

MiniMax-H3 is a joint audiovisual diffusion model (`17k + 5` frame grid at `24fps`) driven in ComfyUI by `BasicGuider` at **`cfg = 1.0` with no negative-prompt branch**. Writing a reliable multi-shot drama requires pairing **single-action-per-shot screenplay structure**, **pixel-audited asset contracts**, **positive-only `cfg=1` prompt shaping**, and a **mandatory human approval gate** before spending cloud GPU credits.

**Required companion skills:** Load `h3-story-director` for `cineforge` CLI orchestration and `h3-prompt-writing` for base/Ref2VA field schemas.

---

## When to Use

- Turning a user's multi-act story idea into a MiniMax-H3 screenplay (`screenplay_director_cut.md`), asset prompt handbook (`asset_generation_prompts.md`), and `storyboard.json`.
- Auditing user-supplied or newly generated character, scene, and prop images before assembling or rendering shots.
- Checking an existing `storyboard.json` for continuity goofs (`穿帮`), `cfg=1` negative-ban leakage, or multi-panel reference drift.

Do **not** use for single non-narrative image edits or non-video coding tasks.

---

## 1. Multi-Act Dramaturgy & Cold-Open Hook Pattern

1. **Zero-Cost Cold-Open Hook (`黄金前 3–5 秒高能前置`)**:
   - Design one visual/emotional peak shot in the climax act (e.g., high-score reveal + hero cheer, dramatic reversal) so post-production FFmpeg can slice those exact 3–5 seconds directly from the rendered feature as **both** a standalone hook clip (`*_hook_clip.mp4`) and a `00:00` cold-open (`*_master_with_hook.mp4`, dipping `0.35s` to black before Act 1). Never spend extra GPU Compute Units rendering a duplicate teaser shot.
2. **`6 : 3 : 1` Shot Rhythm & One Dominant Action Per Shot**:
   - **`60% [A-ROLL]`** character performance beats (`4.5s–11.5s` sweet spot): strictly **ONE dominant physical action** with a clear start pose and end pose. Never cram multi-step fine finger mechanics (tearing tape + unfolding paper + crying) into one shot.
   - **`30% [B-ROLL]`** macro hands, time-passage props, or UI/document reveals: isolates complex prop transitions and locks legible text.
   - **`10% [PILLOW]`** Ozu-style environmental breathing or seasonal transition beats.
3. **Continuous Action vs. Camera-Cut Segmentation & Seam Handoff Law (`连续动作不拆 · 镜头转换才分 · 动接动咬合`)**:
   - **Never split one continuous same-camera action into two video generations**: If an action unfolds continuously from the same viewpoint (or needs only a smooth camera `Push In` / `Pull Out` / `Pan` within H3's `4–15s` window), render it as **ONE single video clip**. Splitting a same-camera continuous movement across two independent diffusion runs guarantees a pose/lighting jump unless bridged via `chain_from_previous: true`.
   - **Split into separate video clips ONLY at true camera or spatio-temporal transitions**: Cut to a new `Shot` in `storyboard.json` only when introducing a distinct camera angle/focal-length shift (e.g., `35mm` rear wide → `85mm` 45° front-side close-up; tabletop macro insert → `85mm` reaction close-up) or a scene/season jump.
   - **Enforce Match-on-Action (`动接动`) or Pose-Match (`态接态`) across every same-scene cut**:
     - *Bad jump-cut seam*: Shot A ends with an untouched letter lying flat on the desk (`frame_idx: -1`), and Shot B starts with the letter already teleported upright against the character's chest.
     - *Good Match-on-Action seam*: Shot A opens on the sharp tabletop letter (`frame_idx: 0` held for 2s), then the character's hands grasp its corners and begin lifting it upward off the desk; Shot B cuts to the `85mm` chest-up angle completing that exact upward motion into a tight embrace.
   - **Zero-Cut In-Place Time-Lapse / Seasonal Morph Rule (`一镜到底不切镜头的四季/时间渐变`)**:
     - In MiniMax-H3, writing `[Shot 2] At MM:SS.mmm` **always triggers a camera edit cut** (often jumping focal distance!). When the director wants a **locked-camera continuous metamorphosis with zero cuts** (e.g., character keeps writing calmly at one desk while clothes and window seasons dissolve from summer → autumn → winter):
       1. Use **ONLY `[Shot 1]`** (zero `[Shot 2]` tags, zero `"cuts to / transitions to"` verbs) and specify `The camera holds a completely locked static shot`;
       2. Generate 2–3 **100% pixel-aligned keyframes** (chaining Frame 2 & 3 via img2img from Frame 1 so camera crop, furniture, and seated writing posture match identically) and pin them along the timeline via `guides` (e.g., `frame_idx: 0`, `77`, `155`), keeping physical hand motion calm and continuous (avoid frantic wide-arm page-flipping).

---

## 2. Asset Prompt Handbook Patterns (`asset_generation_prompts.md`)

| Asset Category | Proven MiniMax-H3 Pattern | Why It Prevents Collapse |
|---|---|---|
| **Multi-season / multi-outfit hero** | Keep turnaround sheets in **`16:9` horizontal 5-panel layout** (Front, Side, Back, Close-up A, Close-up B) even for `9:16` vertical films. Chain Sheet 2..N from `(Sheet 1 + Real Face Ref)`. Assign each outfit a distinct `cast` ID (`hero_summer`, `hero_winter`). | `16:9` gives 3× higher pixel density per panel than `9:16`; separate `cast` IDs let `cineforge validate` catch cross-season wardrobe bleed. |
| **Multi-time-of-day same room** | Generate 1 empty **Mother Plate** first; generate all other seasons/times via img2img referencing the Mother Plate. | Locks window, desk, furniture, and lens perspective for seamless match-cuts. |
| **Multi-angle interior vs. 1-shot crowd** | Keep multi-angle rooms **100% empty** (0 people). For 1-shot crowd scenes (e.g., toddler hero among 15 adults), **bake the hero into the 2D plate** and pin via `mode: "ref2va"` + `guides: [{"image": "...", "frame_idx": 0}]`. | Empty rooms allow `35mm` wide + `85mm` reverse cuts; baked crowd keyframes prevent H3 from stretching a child to adult scale while preserving `<Audio 1>` voice reference support. |
| **Real UI / postal / certificate props** | Use **img2img from real screenshots/photos** (never generic text-to-image fake cards) and pin text-reveal shots at `frame_idx: 0` or `frame_idx: -1` via `guides`. | Preserves authentic layout and exact Chinese/numeric characters with zero diffusion garbling. |

---

## 3. Official Open-Source MiniMax-H3 Prompt Shaping Rules

Synthesized from `MiniMax-AI/MiniMax-H3` (`shot-table-spec.md`, `base-en.txt`, `ref-en.txt`) and `Comfy-Org/docs` (`minimax-h3-prompt-guide.mdx`):

### A. Positive-Only Phrasing (`BasicGuider cfg=1` Law)
`BasicGuider` runs at `cfg = 1` with **no negative branch**. Ban lists (`"never looking at the camera"`, `"no ugly crying"`, `"without folding or crumpling"`, `"zero mouth movement"`, `"do not copy"`) inject those exact unwanted tokens into positive conditioning.

- **Wrong (`cfg=1` contamination):** `"<Subject 1> hugs the card without folding or crumpling it, never looking at the camera, with zero lip-sync mouth movement and no messy crying."`
- **Right (positive physical lock):** `"<Subject 1> holds the stiff cardstock smooth and flat against his chest, keeps his gaze directed softly toward the warm window light, and maintains a gentle sealed-lip smile while crystalline tears glisten cleanly along his lower lashes."`
- *(Exception: `while his lips remain completely closed.` immediately after an off-screen voiceover `</d>` tag is the official H3 training trigger and MUST be kept verbatim.)*

### B. Multi-Panel Reference Sheet Indexing (`Comfy-Org` R2V Rule #9)
When `<Picture N>` is a multi-panel character sheet, explicitly point the shot to the matching panel instead of leaving H3 to guess:
```text
matching the full rear view of the puffy yellow jacket in the center panel of <Picture 1>
matching the tear-glistening proud smile in the far-right close-up panel of <Picture 1>
```

### C. Natural-Sentence Camera Grammar
Embed `Motion Type + Amplitude + Speed` as a natural English verb phrase inside the action (never stack bracketed `[Push in]` Hailuo-2.3 tags at the end of H3 sentences):
- Official motions: `Push In` / `Pull Out`, `Zoom In` / `Zoom Out`, `Pan Left` / `Pan Right`, `Truck Left` / `Truck Right`, `Tilt Up` / `Tilt Down`, `Pedestal Up` / `Pedestal Down`, `Arc Shot`, `Tracking Shot`, `Static Shot`, `Shake Slightly` / `Shake Strongly`, `POV`, `Roll Clockwise` / `Roll Counterclockwise`.
- Modifiers (omit when medium/normal): `with small amplitude` / `with large amplitude`, `at slow speed` / `at fast speed`.

### D. Dialogue `<d>` Punctuation & Audio Cleanliness
- Inside `<d>[Language] ...</d>`: use **only** standard `, . ? !` punctuation. Remove ellipses (`...` / `……`), emojis, and repeated marks (`?!`), which degrade H3 speech intelligibility. Close with one terminal mark before `</d>` and leave a space after `</d>`.
- Off-screen inner monologue syntax:
  ```text
  Using the warm toddler voice timbre referenced from <Audio 1>, <Subject 1> (S1) says in an off-screen voiceover: <d>[Chinese] 早上六点啦, 从今天起, 咕咕嘎嘎一定要考上研究生!</d> while his lips remain completely closed.
  ```
- Keep `(S1)` speaker IDs and dialogue lines **out** of `retention_analysis:`.
- Default `non_diegetic_music:\nN/A` on narrative drama shots so cloud renders deliver a 100% pure diegetic master track for Jianying / FFmpeg whole-track BGM ducking.

---

## 4. Mandatory 7-Point Anti-Goof Audit (`上云前七维防穿帮自审关卡`)

Adapted from `MiniMax-AI/MiniMax-H3` Step 5.5 Self-Check Gate. After reading **every** actual asset image with `read_file`, audit the script and `storyboard.json` against all 7 checks **before** asking the user for render approval:

1. **Clocks, Lamps & Light-Stripe Audit (`时钟与光影穿帮`)**: Read every visible clock digit (`06:00`, `16:00`, `22:00`, `08:30`), lamp on/off state, and floor sunbeam stripe in each scene image. If a daytime/afternoon plot beat uses a plate still showing `"06:00"` on a desk clock, or a `22:00` winter night plate retains bright daytime sunbeam stripes on the floor from img2img inheritance, flag it and either clean the pixels locally (Pillow/inpaint), frame tighter above the floor, or place a foreground prop naturally in front of the clock.
2. **Door/Window Open-State & Physical Contact Audit (`门窗开合与物理接触防“敲空气”穿帮`)**: Check whether doors/windows in the plate are closed, ajar, or already swung 90° open, and verify that any scripted touch (`knocks on door`, `leans on wall`, `presses switch`) has an actual physical surface within arm's reach at the character's standing spot. If a door is already swung 90° open inward away from the threshold, scripting *"knocks on the door/frame"* makes the actor **knock on empty air**—remove the knock completely and enter/greet directly!
3. **Cross-Shot Hero Prop Persistence (`正反打道具消失穿帮`)**: When Shot N places a large hero prop on a surface (e.g., an open silver laptop on a desk), Shot N+1's reverse angle at that same desk **must** either include that prop image in `ref_images` (showing its back lid/screen glow) or frame tight enough that an empty-desk scene plate does not cause the prop to vanish mid-conversation.
4. **Screen-Side Vector & 180° Window-Axis Audit (`左右手入画方向与 180° 窗户轴线防瞬移`)**:
   - Verify viewer-left/right vs. character-left/right: if a mouse sits at **viewer bottom-right**, a character's right hand enters and retracts via **bottom-right foreground**, never dragging diagonally across the keyboard to bottom-left.
   - Verify room geography on reverse close-ups: if a study desk faces a window (so the solid bedroom wall is behind the chair), a front/reverse close-up of the seated character **must not** place that window behind the character's back! Frame from a **45° front-side desk corner angle** (window & lamp light grazing from the front-side, interior wall bokeh behind).
5. **Prop Copy vs. Spoken Line Sync (`道具字样与台词对账`)**: Match dialogue and physical description to the **exact** real prop image (e.g., an initial `376`-point exam score sheet vs. a `"拟录取"` banner; a flat cream single-sheet certificate vs. a red velvet hardcover folder).
6. **Frame-Anchor Blemish Staging (`首尾帧小瑕疵调度遮挡`)**: Inspect hands (5 vs. 6 fingers) and official stamps/text on any image pinned at `frame_idx: 0` or `-1`. Report every blemish to the user; if the user opts to keep an image with a corner typo, stage grip/framing gracefully where possible and avoid macro zoom onto the typo.
7. **Continuity Handoff Spine (`镜头接力链`)**: Reading `continuity_note` from Shot 1 to Shot N must form an unbroken chain of `Fixed Landmarks`, `Character Screen Position & Facing`, `Lighting Baseline`, and explicit `TIME/SPACE CUT` markers.

---

## 5. Battle-Tested Production Pitfalls (`实战高频踩坑与根治对照表`)

| Symptom Observed in Rendered Video | Root Cause in Prompt / Assets | Mandatory Fix |
|---|---|---|
| **Seasonal / time-lapse shot cuts 3 times & jumps camera distance (`三个季节切成三个景别镜头`)** | Prompt used `[Shot 1]`, `[Shot 2] At ...`, `[Shot 3] At ...` and empty room `ref_images` without `guides`. Every `[Shot N]` tag forces an edit cut in H3. | Use **ONLY `[Shot 1]`** + `The camera holds a completely locked static shot`. Generate 2–3 **100% pixel-aligned seated keyframes** via img2img from Frame 1 and pin them via `guides` (`frame_idx: 0, 77, 155`). |
| **Hand/paper twitches wildly during study montage (`翻书鬼畜`)** | Scripting wide-arm page-flipping across a desk inside a 2-second beat. | Keep hand action calm and steady (`left hand rests flat on left page, right hand writes steadily on right page`); omit frantic page-flipping. |
| **Character circles / treadmill-walks outside a gate instead of walking inside (`在校门口外兜圈子走不进去`)** | 1) Frame-0 keyframe had the character standing sideways (90° parallel to gate), forcing a spin; 2) `camera tracks forward behind him` canceled out forward depth recession. | 1) Frame-0 (`frame_idx: 0`) must show the character **from directly behind facing straight down the gate/corridor centerline**; 2) Lock camera to **`completely locked static shot`** (no forward tracking!) and state that the figure **recedes noticeably smaller in perspective depth** past the threshold (keep brisk walk/jog to ~`3.0s–5.0s`, or add a `frame_idx: -1` distant interior keyframe). |
| **Live-action character gets glowing golden laser/anime eyeballs (`眼睛发光变特效眼`)** | Translating Chinese `"眼里闪着光 / 眼底星光"` literally as `starlight reflections` / `sparkle like stars` / `shining eyes`. | Ban `starlight / sparkle / glowing` on live-action eyes. Write: `realistic natural dark-brown irises and normal dark pupils with tiny pinpoint daylight catchlights`. |
| **Actor knocks on thin air (`敲空气穿帮`)** | Scene plate has the door already swung 90° inward away from the doorway threshold, leaving no door panel near the actor's hand. | Remove knocking completely when a door is already open; have the character arrive at the open threshold holding the prop and greet verbally. |
| **Single `ref2va` shot takes 35–40 minutes to render (3–4× slower than normal)** | Passing 5–6 high-res images with `"ref_image_size": "max"` (keeps 2048px short edge per image, exploding DiT attention tokens). | Use **`"ref_image_size": "match"`** whenever a shot passes **4+ reference images** or uses native canvas-aspect keyframes without tiny text. Reserve `"max"` for 2–3 image shots needing fine character-sheet or small-font legibility. |

---

## Red Lines & Rationalization Counter-Table

**Violating the letter of these gates is violating their spirit.**

| Rationalization Excuse | Reality |
|---|---|
| "`cineforge validate` and `--dry-run` passed, and the user earlier asked for the full pipeline, so I should start `cineforge render` now." | **STOP.** Static schema validation cannot catch story pacing or visual continuity goofs. Never run cloud `cineforge render` until the user reviews the final audited shot-by-shot screenplay and explicitly approves rendering. |
| "Adding `'never look at the camera, no ugly crying, without crumpling'` makes the prompt safer." | On H3's `cfg=1` `BasicGuider`, negative words feed directly into positive text conditioning and **cause** those exact defects. Rewrite every constraint as an observable positive state. |
| "I already read the scene prompt when generating the image, so I know what's in the room." | `img2img` routinely carries over `"06:00"` clocks, lit lamps, open doors, or daytime floor sun-bars. Read every actual pixel file and run the 7-Point Anti-Goof Audit. |
| "Ellipses `……` in `<d>[Chinese] ... </d>` sound more emotional." | Official H3 docs confirm ellipses inside `<d>` degrade speech intelligibility and timing. Use a single comma `,` inside `<d>` instead. |
| "Writing `'sparkle like stars / starlight reflections in his eyes'` translates Chinese `'眼里闪着光'` poetically." | In live-action H3, literal `'starlight / sparkle like stars'` triggers supernatural glowing golden laser eyeballs. Translate `'眼里闪着光'` strictly as `'natural dark-brown eyes with realistic tiny pinpoint daylight catchlights on dark pupils'`. |
