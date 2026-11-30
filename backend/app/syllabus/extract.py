"""Bounded syllabus ingestion for pasted text and text-based PDFs."""

from __future__ import annotations

import hashlib
import io
import re
import time
from dataclasses import dataclass
from pathlib import Path

from pypdf import PdfReader
from pypdf.errors import PdfReadError

from ..config import Settings
from .text import NormalizedSyllabus, build_normalized_syllabus, normalize_text

PDF_MAGIC = b"%PDF-"
FILENAME_RE = re.compile(r"[\x00-\x1f/\\]")


class DocumentIngestError(ValueError):
    """A user-facing ingestion failure with a stable HTTP status."""

    def __init__(self, message: str, *, status_code: int = 422) -> None:
        super().__init__(message)
        self.status_code = status_code


@dataclass(frozen=True)
class ExtractedSyllabus:
    normalized: NormalizedSyllabus
    filename: str
    content_type: str
    sha256: str
    byte_size: int
    extractor: str
    extractor_version: str


def clean_filename(value: str | None, *, fallback: str) -> str:
    if not value:
        return fallback
    cleaned = FILENAME_RE.sub("_", Path(value).name).strip()
    if not cleaned:
        return fallback
    return cleaned[:200]


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _validate_size(data: bytes, settings: Settings) -> None:
    if not data:
        raise DocumentIngestError("The uploaded file is empty.", status_code=400)
    if len(data) > settings.max_upload_bytes:
        raise DocumentIngestError(
            f"File is too large: {len(data)} bytes; limit is {settings.max_upload_bytes}.",
            status_code=413,
        )


def _validate_extracted(
    normalized: NormalizedSyllabus,
    settings: Settings,
    *,
    min_chars: int,
    too_short_message: str,
) -> None:
    char_count = len(normalized.text)
    if char_count > settings.max_extracted_chars:
        raise DocumentIngestError(
            "Extracted text exceeds the configured limit; use a shorter syllabus."
        )
    if char_count < min_chars or not any(page.text for page in normalized.pages):
        raise DocumentIngestError(too_short_message)


def extract_pasted_text(
    *, text: str, title: str, settings: Settings, filename: str = "pasted-syllabus.txt"
) -> ExtractedSyllabus:
    raw = text.encode("utf-8")
    _validate_size(raw, settings)
    normalized = build_normalized_syllabus([normalize_text(text)])
    _validate_extracted(
        normalized,
        settings,
        min_chars=settings.min_pasted_chars,
        too_short_message=(
            "Add a little more detail: paste at least "
            f"{settings.min_pasted_chars} characters, such as a few topics or concepts."
        ),
    )
    return ExtractedSyllabus(
        normalized=normalized,
        filename=clean_filename(filename, fallback="pasted-syllabus.txt"),
        content_type="text/plain",
        sha256=_sha256(raw),
        byte_size=len(raw),
        extractor="pasted-text",
        extractor_version="1",
    )


def extract_pdf(
    *, data: bytes, filename: str, settings: Settings, content_type: str = "application/pdf"
) -> ExtractedSyllabus:
    _validate_size(data, settings)
    if not data.startswith(PDF_MAGIC):
        raise DocumentIngestError(
            "This does not look like a PDF. Upload a text-based PDF or paste syllabus text.",
            status_code=400,
        )

    started = time.monotonic()
    try:
        reader = PdfReader(io.BytesIO(data), strict=False)
    except (PdfReadError, ValueError, OSError) as exc:
        raise DocumentIngestError("The PDF could not be read.") from exc

    if reader.is_encrypted:
        try:
            if reader.decrypt("") == 0:
                raise DocumentIngestError("Encrypted PDFs are not supported.")
        except DocumentIngestError:
            raise
        except Exception as exc:
            raise DocumentIngestError("Encrypted PDFs are not supported.") from exc

    try:
        page_count = len(reader.pages)
    except Exception as exc:
        raise DocumentIngestError("The PDF page count could not be read.") from exc
    if page_count == 0:
        raise DocumentIngestError("The PDF has no pages.")
    if page_count > settings.max_pdf_pages:
        raise DocumentIngestError(f"PDF has {page_count} pages; limit is {settings.max_pdf_pages}.")

    page_texts: list[str] = []
    for page_number, page in enumerate(reader.pages, start=1):
        if time.monotonic() - started > settings.pdf_extract_timeout_seconds:
            raise DocumentIngestError(
                "PDF extraction exceeded the processing-time limit.", status_code=504
            )
        try:
            page_texts.append(page.extract_text() or "")
        except Exception as exc:
            raise DocumentIngestError(
                f"Text could not be extracted from page {page_number}."
            ) from exc

    if time.monotonic() - started > settings.pdf_extract_timeout_seconds:
        raise DocumentIngestError(
            "PDF extraction exceeded the processing-time limit.", status_code=504
        )

    normalized = build_normalized_syllabus(page_texts)
    _validate_extracted(
        normalized,
        settings,
        min_chars=settings.min_extracted_chars,
        too_short_message=(
            "No usable text was extracted. Text-based PDFs only; scanned PDFs and OCR "
            "are not supported in this phase."
        ),
    )
    return ExtractedSyllabus(
        normalized=normalized,
        filename=clean_filename(filename, fallback="syllabus.pdf"),
        content_type=content_type or "application/pdf",
        sha256=_sha256(data),
        byte_size=len(data),
        extractor="pypdf",
        extractor_version="7.x",
    )
