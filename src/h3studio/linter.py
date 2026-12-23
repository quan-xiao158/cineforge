"""Static pre-render anti-artifact linter encoding CineForge MiniMax-H3 best practices."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Literal, Optional

from PIL import Image
from pydantic import BaseModel, Field

from h3studio.media import probe_audio_duration
from h3studio.models import effective_duration_sec
from h3studio.pipeline import load_storyboard

_DIALOGUE_TAG_RE = re.compile(r"<d>(?:\s*\[[^\]]+\]\s*)?(.+?)</d>", re.DOTALL)
_SHOT_TAG_RE = re.compile(r"\[Shot\s+(\d+)\]", re.IGNORECASE)
_EMOJI_RE = re.compile(r"[\U0001F300-\U0001FAFF\u2600-\u27BF]")

_NEGATIVE_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\bnever\s+look(?:s|ing)?\s+at\s+(?:the\s+)?camera\b", re.IGNORECASE), "never look at camera"),
    (re.compile(r"\bnever\s+looks\b", re.IGNORECASE), "never looks"),
    (re.compile(r"\bwithout\s+crumpling\b", re.IGNORECASE), "without crumpling"),
    (re.compile(r"\bno\s+messy\b", re.IGNORECASE), "no messy"),
    (re.compile(r"\bno\s+crying\b", re.IGNORECASE), "no crying"),
    (re.compile(r"\bdo\s+not\s+look\b", re.IGNORECASE), "do not look"),
    (re.compile(r"\bdon['’]t\s+look\b", re.IGNORECASE), "don't look"),
    (re.compile(r"\bzero\s+mouth\s+movement\b", re.IGNORECASE), "zero mouth movement"),
    (re.compile(r"\bavoid\s+looking\b", re.IGNORECASE), "avoid looking"),
    (re.compile(r"\bnot\s+looking\s+at\s+(?:the\s+)?camera\b", re.IGNORECASE), "not looking at camera"),
]

_FANTASY_EYE_RE = re.compile(
    r"\b(starlight|sparkle\s+like\s+stars|shining\s+eyes|glowing\s+eyes|glowing\s+pupils|starry\s+eyes)\b",
    re.IGNORECASE,
)

_STATIC_ONETAKE_RE = re.compile(
    r"\b(completely\s+locked\s+static\s+shot|single\s+continuous\s+take|one-take|zero\s+camera\s+cuts)\b",
    re.IGNORECASE,
)

_TRACK_FORWARD_RE = re.compile(
    r"\b(tracks?\s+forward|doll(?:y|ies)\s+forward|pushes?\s+forward\s+behind)\b",
    re.IGNORECASE,
)

_WALKIN_RE = re.compile(
    r"\b(walks?\s+into|runs?\s+into|walks?\s+away\s+into|enters?\s+the\s+gate|walks?\s+down\s+the\s+corridor)\b",
    re.IGNORECASE,
)

_PANEL_KEYWORD_RE = re.compile(
    r"\b(panel|left|center|right|rear|front|close-up|profile)\b",
    re.IGNORECASE,
)


class LintFinding(BaseModel):
    """Single lint diagnostic returned by lint_storyboard."""

    rule_id: str
    severity: Literal["error", "warning", "info"]
    shot_id: Optional[str] = None
    message: str
    suggestion: str


class LintReport(BaseModel):
    """Aggregated lint report across a storyboard."""

    story_id: str
    title: str
    error_count: int = 0
    warning_count: int = 0
    info_count: int = 0
    findings: list[LintFinding] = Field(default_factory=list)


def _strip_dialogue_blocks(prompt: str) -> str:
    return _DIALOGUE_TAG_RE.sub(" ", prompt)


def lint_storyboard(
    storyboard_path: Path,
    *,
    backend_override: Optional[str] = None,
) -> LintReport:
    """Run deterministic anti-artifact lint rules over a storyboard without touching GPU."""
    sb, story_dir = load_storyboard(storyboard_path)
    findings: list[LintFinding] = []
    multi_shot_story = len(sb.shots) > 1

    for shot in sb.shots:
        eff_backend = sb.effective_shot_backend(shot, backend_override=backend_override)
        is_h3 = eff_backend == "colab_h3"
        non_dialogue = _strip_dialogue_blocks(shot.prompt)
        # Preserve official H3 voiceover closed-lip lock phrase from negative-word checks
        non_dialogue_filtered = re.sub(
            r"lips\s+remain\s+completely\s+closed",
            " ",
            non_dialogue,
            flags=re.IGNORECASE,
        )

        if is_h3:
            # Rule 1: H3_NEGATIVE_PHRASE
            hit_phrases: list[str] = []
            for pat, label in _NEGATIVE_PATTERNS:
                if pat.search(non_dialogue_filtered):
                    hit_phrases.append(label)
            if hit_phrases:
                findings.append(
                    LintFinding(
                        rule_id="H3_NEGATIVE_PHRASE",
                        severity="warning",
                        shot_id=shot.id,
                        message=f"Negative wording in prompt may activate undesired traits in BasicGuider cfg=1: {', '.join(hit_phrases)}.",
                        suggestion="Rewrite as positive physical state descriptions (only keep 'while his/her lips remain completely closed.' after voiceover <d>).",
                    )
                )

            # Rule 2: H3_FANTASY_EYE_TRIGGER
            eye_match = _FANTASY_EYE_RE.search(non_dialogue)
            if eye_match:
                findings.append(
                    LintFinding(
                        rule_id="H3_FANTASY_EYE_TRIGGER",
                        severity="warning",
                        shot_id=shot.id,
                        message=f"Literary eye glow phrase '{eye_match.group(0)}' can trigger glowing laser-eye artifacts.",
                        suggestion="Use photographic wording: 'realistic natural dark-brown irises with tiny pinpoint daylight catchlights'.",
                    )
                )

            # Rule 4: H3_MULTI_SHOT_STATIC_CONFLICT
            shot_indices = [int(m.group(1)) for m in _SHOT_TAG_RE.finditer(shot.prompt)]
            if any(idx >= 2 for idx in shot_indices) and _STATIC_ONETAKE_RE.search(non_dialogue):
                findings.append(
                    LintFinding(
                        rule_id="H3_MULTI_SHOT_STATIC_CONFLICT",
                        severity="error",
                        shot_id=shot.id,
                        message="Prompt combines [Shot 2]+ cut tags with a locked static/one-take directive, causing unintended hard cuts.",
                        suggestion="Keep only [Shot 1] for continuous locked-camera transitions, or remove locked one-take wording if cutting intentionally.",
                    )
                )

            # Rule 5: H3_REF_SIZE_PERF
            if shot.mode == "ref2va" and len(shot.ref_images) >= 4 and shot.ref_image_size == "max":
                findings.append(
                    LintFinding(
                        rule_id="H3_REF_SIZE_PERF",
                        severity="warning",
                        shot_id=shot.id,
                        message=f"{len(shot.ref_images)} ref_images with ref_image_size='max' can triple GPU render time.",
                        suggestion="Set ref_image_size='match' when passing 4 or more reference images.",
                    )
                )

            # Rule 6: H3_STATIC_CAMERA_WALKIN
            if _TRACK_FORWARD_RE.search(non_dialogue) and _WALKIN_RE.search(non_dialogue):
                findings.append(
                    LintFinding(
                        rule_id="H3_STATIC_CAMERA_WALKIN",
                        severity="warning",
                        shot_id=shot.id,
                        message="Forward camera tracking paired with depth walk-in/walk-away can cancel parallax and make the subject jog in place.",
                        suggestion="Use 'completely locked static shot' and describe the subject shrinking in perspective across the threshold.",
                    )
                )

            # Rule 7: H3_VOICEOVER_LIP_LOCK
            if "says in an off-screen voiceover" in non_dialogue.lower() and "lips remain completely closed" not in non_dialogue.lower():
                findings.append(
                    LintFinding(
                        rule_id="H3_VOICEOVER_LIP_LOCK",
                        severity="warning",
                        shot_id=shot.id,
                        message="Off-screen voiceover prompt is missing the official closed-lip anchor.",
                        suggestion="Append 'while his/her lips remain completely closed.' immediately after the voiceover </d> tag.",
                    )
                )

            # Rule 8: H3_PANEL_INDEX_HINT
            if shot.mode == "ref2va" and shot.ref_images and not _PANEL_KEYWORD_RE.search(non_dialogue):
                wide_ref: Optional[str] = None
                for rel in shot.ref_images:
                    if rel.strip().lower().startswith(("http://", "https://", "asset://", "data:")):
                        continue
                    img_path = sb.resolve_asset_path(story_dir, rel)
                    if not img_path.is_file():
                        continue
                    try:
                        with Image.open(img_path) as im:
                            w, h = im.size
                        if h > 0 and (w / float(h)) >= 1.65:
                            wide_ref = rel
                            break
                    except Exception:
                        continue
                if wide_ref:
                    findings.append(
                        LintFinding(
                            rule_id="H3_PANEL_INDEX_HINT",
                            severity="info",
                            shot_id=shot.id,
                            message=f"Wide reference sheet '{wide_ref}' used without explicit panel-position wording in prompt.",
                            suggestion="Specify the exact panel index (e.g., 'center rear panel of <Picture 1>' or 'fourth close-up panel').",
                        )
                    )

        # Rule 3: H3_DIALOGUE_PUNCTUATION (all backends)
        for d_match in _DIALOGUE_TAG_RE.finditer(shot.prompt):
            line = d_match.group(1)
            bad_tokens: list[str] = []
            if "..." in line or "……" in line:
                bad_tokens.append("ellipsis")
            if "~" in line or "～" in line:
                bad_tokens.append("tilde")
            if _EMOJI_RE.search(line):
                bad_tokens.append("emoji")
            if bad_tokens:
                findings.append(
                    LintFinding(
                        rule_id="H3_DIALOGUE_PUNCTUATION",
                        severity="error",
                        shot_id=shot.id,
                        message=f"Dialogue line inside <d> contains unsupported punctuation ({', '.join(bad_tokens)}): {line.strip()}",
                        suggestion="Use only standard punctuation (, . ? !) inside <d>...</d>.",
                    )
                )

        # Rule 9: H3_MISSING_CONTINUITY_NOTE
        if multi_shot_story and not (shot.continuity_note and shot.continuity_note.strip()):
            findings.append(
                LintFinding(
                    rule_id="H3_MISSING_CONTINUITY_NOTE",
                    severity="info",
                    shot_id=shot.id,
                    message="Multi-shot storyboard shot is missing continuity_note.",
                    suggestion="Record lighting, pose hand-off, prop state, and camera axis in continuity_note.",
                )
            )

        # Rule 10: H3_AUDIO_TRUNCATION_RISK
        if shot.dialogue_audio and not shot.auto_fit_duration:
            da_path = sb.resolve_asset_path(story_dir, shot.dialogue_audio)
            if da_path.is_file():
                try:
                    audio_dur = probe_audio_duration(da_path)
                    eff_dur = effective_duration_sec(shot.duration_sec, fps=sb.fps)
                    if audio_dur > eff_dur + 0.05:
                        findings.append(
                            LintFinding(
                                rule_id="H3_AUDIO_TRUNCATION_RISK",
                                severity="error",
                                shot_id=shot.id,
                                message=f"dialogue_audio ({audio_dur:.2f}s) exceeds snapped shot duration ({eff_dur:.2f}s).",
                                suggestion="Run `cineforge sync-audio-durations --write` or set auto_fit_duration=true.",
                            )
                        )
                except Exception:
                    pass

    return LintReport(
        story_id=sb.story_id,
        title=sb.title,
        error_count=sum(1 for f in findings if f.severity == "error"),
        warning_count=sum(1 for f in findings if f.severity == "warning"),
        info_count=sum(1 for f in findings if f.severity == "info"),
        findings=findings,
    )
