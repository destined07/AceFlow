"""Deterministic video plan for the default fake/demo LLM provider."""

from __future__ import annotations

import json
import re
from typing import TYPE_CHECKING, Any

from .planner import CONCEPT_MARKER

if TYPE_CHECKING:
    from ..llm.base import Message

_TAG_RE = re.compile(r"<[^>]*>")


def _concept_from_messages(messages: list[Message]) -> dict[str, Any]:
    user = next(
        (
            message.content
            for message in reversed(messages)
            if message.role == "user" and CONCEPT_MARKER in message.content
        ),
        "",
    )
    if not user:
        raise RuntimeError("Fake video director received no concept data")
    raw = user.split(CONCEPT_MARKER, 1)[1].lstrip(":\n")
    # Repair messages append prose after the JSON object; take the first object.
    decoder = json.JSONDecoder()
    try:
        payload, _end = decoder.raw_decode(raw)
    except json.JSONDecodeError as exc:
        raise RuntimeError("Fake video director could not parse concept JSON") from exc
    if not isinstance(payload, dict):
        raise RuntimeError("Fake video director expected a concept object")
    return payload


def _clean(value: Any, fallback: str, limit: int = 90) -> str:
    text = _TAG_RE.sub(" ", str(value or ""))
    text = re.sub(r"\s+", " ", text).strip()
    return text[:limit].rstrip(" .:,-") or fallback


def _scene_source(title: str, subtitle: str, *, shapes: bool) -> str:
    title_literal = json.dumps(title, ensure_ascii=False)
    subtitle_literal = json.dumps(subtitle, ensure_ascii=False)
    if not shapes:
        return f"""from manim import *

class AceFlowScene(Scene):
    def construct(self):
        title = Text({title_literal}, font_size=40, color=BLUE_B)
        subtitle = Text({subtitle_literal}, font_size=24, color=GRAY_A)
        subtitle.next_to(title, DOWN, buff=0.45)
        underline = Line(LEFT * 3.2, RIGHT * 3.2, color=GREEN)
        underline.next_to(subtitle, DOWN, buff=0.35)
        self.play(Write(title), FadeIn(subtitle, shift=UP))
        self.play(Create(underline))
        self.wait(2.5)
        self.play(FadeOut(VGroup(title, subtitle, underline)))
"""
    return f"""from manim import *

class AceFlowScene(Scene):
    def construct(self):
        title = Text({title_literal}, font_size=34, color=BLUE_B).to_edge(UP)
        idea = Text({subtitle_literal}, font_size=25, color=GRAY_A)
        idea.next_to(title, DOWN, buff=0.35)
        left = RoundedRectangle(width=3.0, height=1.5, corner_radius=0.2, color=GREEN)
        right = RoundedRectangle(width=3.0, height=1.5, corner_radius=0.2, color=GOLD)
        left.shift(LEFT * 2.4 + DOWN * 0.8)
        right.shift(RIGHT * 2.4 + DOWN * 0.8)
        left_label = Text("Idea", font_size=26).move_to(left)
        right_label = Text("Practice", font_size=26).move_to(right)
        arrow = Arrow(left.get_right(), right.get_left(), buff=0.2, color=WHITE)
        self.play(Write(title), FadeIn(idea))
        self.play(Create(left), Create(right), Write(left_label), Write(right_label))
        self.play(GrowArrow(arrow))
        self.wait(2.5)
        self.play(FadeOut(VGroup(title, idea, left, right, left_label, right_label, arrow)))
"""


def build_fake_video_plan(messages: list[Message]) -> dict[str, Any]:
    concept = _concept_from_messages(messages)
    title = _clean(concept.get("title"), "Concept walkthrough")
    description = _clean(concept.get("description"), "Build an intuition for this concept.", 160)
    quote = _clean(concept.get("source_quote"), "Use the syllabus definition as the anchor.", 150)
    dependents = concept.get("dependents")
    next_step = (
        _clean(dependents[0], "Apply the idea", 60)
        if isinstance(dependents, list) and dependents
        else "Apply the idea"
    )

    return {
        "title": title[:200],
        "summary": f"A two-clip walkthrough of {title} grounded in the supplied lesson text.",
        "clips": [
            {
                "title": f"{title[:120]} — the big idea",
                "objective": f"State what {title} means and why it matters.",
                "narration": f"{title}. {description}",
                "visual_plan": "Show the concept title, the core definition, and an underline cue.",
                "duration_seconds": 9.0,
                "manim_source": _scene_source(title, description, shapes=False),
            },
            {
                "title": f"{title[:120]} — connect and apply",
                "objective": f"Connect {title} to the next skill and a concrete practice step.",
                "narration": (
                    f"Anchor the definition in the syllabus: {quote} "
                    f"Next, connect it to {next_step}."
                ),
                "visual_plan": (
                    "Place the idea and its next step in two labeled boxes with an arrow."
                ),
                "duration_seconds": 11.0,
                "manim_source": _scene_source(f"Apply: {title}", f"Next: {next_step}", shapes=True),
            },
        ],
    }
