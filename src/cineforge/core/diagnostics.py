"""Unified diagnostics and lint finding models for CineForge v2."""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel


class Diagnostic(BaseModel):
    """Single validation or lint finding emitted by core checks or Provider plugins."""

    rule_id: str
    severity: Literal["error", "warning", "info"]
    message: str
    suggestion: str = ""
    shot_id: Optional[str] = None


LintFinding = Diagnostic
