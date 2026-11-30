"""Syllabus ingestion bounds, extraction, and page provenance."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from phase1_helpers import SYLLABUS, make_text_pdf, pdf_bytes, register

from app.config import Settings
from app.syllabus.extract import DocumentIngestError, extract_pasted_text, extract_pdf
from app.syllabus.text import normalize_text


def test_pasted_text_is_normalized_and_bounded(settings: Settings) -> None:
    split_at = SYLLABUS.index(" Continuity")
    extracted = extract_pasted_text(
        text=f"  {SYLLABUS[:split_at]}\n\n   {SYLLABUS[split_at:]}  ",
        title="Syllabus",
        settings=settings,
    )
    assert extracted.normalized.text == SYLLABUS
    assert extracted.normalized.pages[0].char_start == 0
    assert extracted.normalized.pages[0].char_end == len(SYLLABUS)
    assert "  " not in extracted.normalized.text


def test_pdf_extraction_keeps_page_level_provenance(settings: Settings) -> None:
    first = "Unit 1: Algorithms. " + SYLLABUS[:100]
    second = "Unit 2: Data structures. " + SYLLABUS[100:220]
    extracted = extract_pdf(
        data=make_text_pdf([first, second]), filename="syllabus.pdf", settings=settings
    )
    assert extracted.extractor == "pypdf"
    assert extracted.extractor_version.startswith("7")
    assert extracted.normalized.text == f"{normalize_text(first)}\n\n{normalize_text(second)}"
    assert len(extracted.normalized.pages) == 2
    assert extracted.normalized.pages[0].char_start == 0
    assert extracted.normalized.pages[0].char_end == len(normalize_text(first))
    assert extracted.normalized.pages[1].char_start == len(normalize_text(first)) + 2
    assert extracted.normalized.pages[1].text.startswith("Unit 2: Data structures")


def test_short_pasted_topic_list_is_accepted(settings: Settings) -> None:
    extracted = extract_pasted_text(
        text="dp\nbitmasking\nnumber theory\nstl\nstring",
        title="DSA",
        settings=settings,
    )
    assert extracted.normalized.text == "dp bitmasking number theory stl string"
    assert extracted.extractor == "pasted-text"


def test_very_short_pasted_text_is_rejected(settings: Settings) -> None:
    with pytest.raises(DocumentIngestError, match="Add a little more detail"):
        extract_pasted_text(text="dp", title="DSA", settings=settings)


def test_scanned_pdf_and_non_pdf_are_rejected(settings: Settings) -> None:
    empty_pdf = make_text_pdf([""])
    with pytest.raises(DocumentIngestError, match="No usable text"):
        extract_pdf(data=empty_pdf, filename="scan.pdf", settings=settings)
    with pytest.raises(DocumentIngestError, match="does not look like a PDF") as exc:
        extract_pdf(data=b"not a pdf", filename="fake.pdf", settings=settings)
    assert exc.value.status_code == 400


def test_oversized_documents_are_rejected(settings: Settings) -> None:
    strict = settings.model_copy(update={"max_upload_bytes": 64})
    with pytest.raises(DocumentIngestError) as exc:
        extract_pdf(data=pdf_bytes(), filename="syllabus.pdf", settings=strict)
    assert exc.value.status_code == 413

    text = settings.model_copy(update={"max_extracted_chars": 40})
    with pytest.raises(DocumentIngestError, match="exceeds the configured limit"):
        extract_pasted_text(text=SYLLABUS, title="Syllabus", settings=text)


def test_pdf_upload_endpoint_rejects_bad_payloads(client: TestClient) -> None:
    register(client)
    bad = client.post(
        "/api/syllabi/pdf",
        files={"file": ("fake.pdf", b"not a pdf", "application/pdf")},
    )
    assert bad.status_code == 400
    assert "does not look like" in bad.json()["detail"]

    empty = client.post(
        "/api/syllabi/pdf",
        files={"file": ("empty.pdf", b"", "application/pdf")},
    )
    assert empty.status_code == 400

    uploaded = client.post(
        "/api/syllabi/pdf",
        files={"file": ("syllabus.pdf", pdf_bytes(), "application/pdf")},
        data={"title": "Real PDF"},
    )
    assert uploaded.status_code == 201, uploaded.text
    body = uploaded.json()
    assert body["page_count"] == 1
    assert body["extractor"] == "pypdf"


def test_api_rejects_empty_and_very_short_pasted_text(client: TestClient) -> None:
    register(client)
    response = client.post("/api/syllabi/text", json={"title": "Syllabus", "text": "   "})
    assert response.status_code == 422

    short = client.post("/api/syllabi/text", json={"title": "Syllabus", "text": "dp"})
    assert short.status_code == 422
    assert "Add a little more detail" in short.json()["detail"]
