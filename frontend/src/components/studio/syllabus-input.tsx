"use client";

import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { ApiError, ingestPdf, ingestText, type DocumentOut } from "@/lib/api";
import { cn } from "@/lib/utils";
import { describeError, type JobFailure, type JobView } from "./types";

type Props = {
  documents: DocumentOut[];
  selectedDocumentId: string | null;
  onSelectDocument: (id: string) => void;
  onIngested: (document: DocumentOut) => void;
  onGenerate: (documentId: string, graphTitle: string) => void;
  job: JobView | null;
  jobFailure: JobFailure | null;
  disabled: boolean;
  busy: boolean;
};

type Tab = "text" | "pdf";

export function SyllabusInput({
  documents,
  selectedDocumentId,
  onSelectDocument,
  onIngested,
  onGenerate,
  job,
  jobFailure,
  disabled,
  busy,
}: Props) {
  const [tab, setTab] = useState<Tab>("text");
  const [title, setTitle] = useState("Phase 1 syllabus");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [graphTitle, setGraphTitle] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastIngestedId, setLastIngestedId] = useState<string | null>(null);

  const selected = documents.find((item) => item.id === (lastIngestedId ?? selectedDocumentId)) ?? null;
  const canGenerate = !disabled && !busy && Boolean(selected);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const document =
        tab === "text"
          ? await ingestText(title.trim() || "Untitled syllabus", text)
          : await ingestPdf(file as File, title.trim() || undefined);
      setLastIngestedId(document.id);
      onIngested(document);
    } catch (caught) {
      if (caught instanceof ApiError && caught.issues.length > 0) {
        setError(`${caught.message}: ${caught.issues.map((issue) => issue.message).join("; ")}`);
      } else {
        setError(describeError(caught));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="rounded-xl border border-border bg-card/70 p-5" aria-label="Syllabus input">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-primary">02 · source</p>
          <h2 className="mt-1 text-lg font-semibold tracking-tight">Add a syllabus</h2>
        </div>
        <span className="rounded-full border border-border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
          text or pdf
        </span>
      </div>

      {disabled ? (
        <p className="mt-4 rounded-md border border-border bg-black/20 p-3 text-xs text-muted-foreground">
          Create an account or sign in to ingest a syllabus.
        </p>
      ) : null}

      <div role="tablist" aria-label="Syllabus format" className="mt-5 flex gap-1 rounded-lg border border-border bg-black/20 p-1">
        {(["text", "pdf"] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            disabled={disabled || submitting}
            onClick={() => {
              setTab(value);
              setError(null);
            }}
            className={cn(
              "flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50",
              tab === value
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {value === "text" ? "Pasted text" : "PDF upload"}
          </button>
        ))}
      </div>

      <form className="mt-4 space-y-3" onSubmit={(event) => void submit(event)}>
        <label className="block text-xs text-muted-foreground">
          Syllabus title
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={200}
            disabled={disabled || submitting}
            className="mt-1 w-full rounded-md border border-border bg-black/25 px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
          />
        </label>

        {tab === "text" ? (
          <label className="block text-xs text-muted-foreground">
            Syllabus text
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              rows={9}
              required
              disabled={disabled || submitting}
              placeholder="Unit 1: Foundations…\nTopic 1: Linear equations…"
              className="mt-1 w-full resize-y rounded-md border border-border bg-black/25 px-3 py-2 font-mono text-xs leading-5 text-foreground outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
            />
          </label>
        ) : (
          <label className="block text-xs text-muted-foreground">
            PDF file
            <input
              type="file"
              accept="application/pdf,.pdf"
              required
              disabled={disabled || submitting}
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              className="mt-1 w-full rounded-md border border-border bg-black/25 px-3 py-2 text-xs text-foreground file:mr-3 file:rounded file:border-0 file:bg-primary/15 file:px-2 file:py-1 file:text-primary disabled:opacity-50"
            />
          </label>
        )}

        <Button type="submit" disabled={disabled || submitting || (tab === "pdf" && !file)} className="w-full">
          {submitting ? "Extracting…" : "Ingest syllabus"}
        </Button>
      </form>

      {error ? (
        <p role="alert" className="mt-3 rounded-md border border-red-500/30 bg-red-500/10 p-2 text-xs text-red-200">
          {error}
        </p>
      ) : null}

      {selected ? (
        <div className="mt-4 rounded-lg border border-border bg-black/20 p-3" aria-label="Extraction metadata">
          <div className="flex items-center justify-between gap-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              extraction metadata
            </p>
            <span className="font-mono text-[10px] text-primary">{selected.extractor}</span>
          </div>
          <p className="mt-2 break-all text-sm font-medium">{selected.filename}</p>
          <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Pages</dt>
              <dd className="font-mono">{selected.page_count}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Characters</dt>
              <dd className="font-mono">{selected.char_count}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Bytes</dt>
              <dd className="font-mono">{selected.byte_size}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Type</dt>
              <dd className="truncate font-mono">{selected.content_type}</dd>
            </div>
          </dl>
          <p className="mt-2 truncate font-mono text-[10px] text-muted-foreground" title={selected.sha256}>
            sha256 {selected.sha256.slice(0, 16)}…
          </p>
        </div>
      ) : null}

      {documents.length > 1 ? (
        <div className="mt-3">
          <p className="text-[11px] text-muted-foreground">Previously ingested</p>
          <div className="mt-1 flex flex-wrap gap-1">
            {documents.slice(0, 4).map((document) => (
              <button
                key={document.id}
                type="button"
                disabled={disabled}
                onClick={() => {
                  setLastIngestedId(document.id);
                  onSelectDocument(document.id);
                }}
                className={cn(
                  "rounded border px-2 py-1 text-[11px] disabled:opacity-50",
                  document.id === (lastIngestedId ?? selectedDocumentId)
                    ? "border-primary/40 bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:text-foreground",
                )}
              >
                {document.filename}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="mt-4 border-t border-border pt-4">
        <label className="block text-xs text-muted-foreground">
          Graph title (optional)
          <input
            value={graphTitle}
            onChange={(event) => setGraphTitle(event.target.value)}
            maxLength={200}
            disabled={disabled || busy}
            placeholder="Defaults to the analyst title"
            className="mt-1 w-full rounded-md border border-border bg-black/25 px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
          />
        </label>
        <Button onClick={() => selected && onGenerate(selected.id, graphTitle.trim())} disabled={!canGenerate} className="mt-3 w-full">
          {busy ? "Generating…" : "Generate graph"}
        </Button>
        <p className="mt-2 text-[11px] leading-4 text-muted-foreground">
          Generation is a proposal only. A job is queued and polled with a bounded limit; nothing is
          published automatically.
        </p>
      </div>

      {job ? (
        <div className="mt-3 rounded-md border border-border bg-black/20 p-3 text-xs" aria-live="polite">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
            generation job
          </p>
          <p className="mt-1 flex items-center justify-between gap-2">
            <span className="truncate font-mono">{job.id}</span>
            <span className="rounded bg-accent/15 px-2 py-0.5 font-mono text-accent">{job.status}</span>
          </p>
          <p className="mt-1 text-muted-foreground">Attempt {job.attempts}</p>
        </div>
      ) : null}

      {jobFailure ? (
        <div role="alert" className="mt-3 rounded-md border border-red-500/30 bg-red-500/10 p-3 text-xs">
          <p className="text-red-200">{jobFailure.message}</p>
          {jobFailure.issues.length > 0 ? (
            <ul className="mt-2 space-y-1">
              {jobFailure.issues.map((issue) => (
                <li key={`${issue.code}-${issue.path}`} className="font-mono text-[11px] text-red-100">
                  {issue.code} · {issue.path} · {issue.message}
                </li>
              ))}
            </ul>
          ) : null}
          <p className="mt-2 text-red-200/80">Fix the syllabus text, ingest it again, and generate a new graph.</p>
        </div>
      ) : null}
    </section>
  );
}
