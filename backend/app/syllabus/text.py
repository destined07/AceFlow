"""Whitespace normalization and page-offset helpers.

Every stored span points into `normalized_text`, so a quote from the analyst can
be resolved deterministically without re-reading the original PDF.
"""

from __future__ import annotations

import re
from dataclasses import dataclass


@dataclass(frozen=True)
class PageText:
    page_number: int
    text: str
    char_start: int
    char_end: int


@dataclass(frozen=True)
class NormalizedSyllabus:
    pages: list[PageText]
    text: str


_WS_RE = re.compile(r"\s+")


def normalize_text(value: str) -> str:
    """Collapse all whitespace to single spaces and strip unsafe control chars."""
    cleaned = value.replace("\r\n", "\n").replace("\r", "\n").replace("\u00a0", " ")
    cleaned = "".join(
        char if char in "\n\t" or (ord(char) >= 32 and ord(char) != 127) else " "
        for char in cleaned
    )
    return _WS_RE.sub(" ", cleaned).strip()


def build_normalized_syllabus(page_texts: list[str]) -> NormalizedSyllabus:
    normalized_pages: list[str] = [normalize_text(page) for page in page_texts]
    pages: list[PageText] = []
    cursor = 0
    for index, text in enumerate(normalized_pages, start=1):
        pages.append(
            PageText(
                page_number=index,
                text=text,
                char_start=cursor,
                char_end=cursor + len(text),
            )
        )
        cursor += len(text) + 2
    text = "\n\n".join(normalized_pages)
    return NormalizedSyllabus(pages=pages, text=text)
