"use client";

import { useState, type FormEvent } from "react";
import { FileText, Sparkles, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { JobFailure } from "./types";

export type StarterInput = {
  mode: "text" | "pdf";
  title: string;
  text: string;
  file: File | null;
};

type Props = {
  busy: boolean;
  failure: JobFailure | null;
  onGenerate: (input: StarterInput) => void;
};

type Tab = "text" | "pdf";

export function LearningStarter({ busy, failure, onGenerate }: Props) {
  const [tab, setTab] = useState<Tab>("text");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);

  const canGenerate =
    !busy && (tab === "text" ? text.trim().length > 0 : file !== null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canGenerate) return;
    onGenerate({
      mode: tab,
      title: title.trim(),
      text: text.trim(),
      file,
    });
  }

  return (
    <form
      onSubmit={submit}
      className="rounded-2xl border border-border bg-card p-5 shadow-[0_12px_40px_rgba(20,32,27,0.05)] sm:p-7"
    >
      <div
        role="tablist"
        aria-label="Syllabus format"
        className="mx-auto flex w-full max-w-xs gap-1 rounded-full border border-border bg-muted/70 p-1"
      >
        {(
          [
            { value: "text", label: "Paste text", icon: FileText },
            { value: "pdf", label: "Upload PDF", icon: Upload },
          ] as const
        ).map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            disabled={busy}
            onClick={() => setTab(value)}
            className={cn(
              "flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-medium transition-colors disabled:opacity-60",
              tab === value
                ? "bg-white text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-3.5" aria-hidden />
            {label}
          </button>
        ))}
      </div>

      <div className="mt-5">
        <label className="block text-xs font-medium text-muted-foreground" htmlFor="map-title">
          Map title <span className="font-normal">(optional)</span>
        </label>
        <input
          id="map-title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={200}
          disabled={busy}
          placeholder="e.g. Biology · Cell division"
          className="mt-1.5 w-full rounded-xl border border-border bg-white px-3.5 py-2.5 text-sm text-foreground outline-none placeholder:text-muted-foreground/70 focus:ring-2 focus:ring-ring disabled:opacity-60"
        />
      </div>

      {tab === "text" ? (
        <div className="mt-4">
          <label className="sr-only" htmlFor="syllabus-text">
            Syllabus text
          </label>
          <textarea
            id="syllabus-text"
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={9}
            required
            disabled={busy}
            placeholder={"Paste your syllabus here…\n\nUnit 1: Foundations\nTopic: Linear equations\nConcept: Slope as a rate of change"}
            className="w-full resize-y rounded-xl border border-border bg-white px-4 py-3.5 text-sm leading-6 text-foreground outline-none placeholder:text-muted-foreground/60 focus:ring-2 focus:ring-ring disabled:opacity-60"
          />
        </div>
      ) : (
        <div className="mt-4">
          <label
            htmlFor="syllabus-pdf"
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              const dropped = event.dataTransfer.files?.[0];
              if (dropped?.type === "application/pdf" || dropped?.name.endsWith(".pdf")) {
                setFile(dropped);
              }
            }}
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-12 text-center transition-colors",
              dragging
                ? "border-primary bg-primary/5"
                : "border-border bg-muted/30 hover:border-primary/40",
              busy ? "pointer-events-none opacity-60" : "",
            )}
          >
            <span className="grid size-11 place-items-center rounded-full bg-primary/10 text-primary">
              <Upload className="size-5" aria-hidden />
            </span>
            <span className="mt-3 text-sm font-medium text-foreground">
              {file ? file.name : "Drop a PDF here, or choose a file"}
            </span>
            <span className="mt-1 text-xs text-muted-foreground">
              Text-based PDFs work best. Scanned pages are not supported.
            </span>
            <input
              id="syllabus-pdf"
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              disabled={busy}
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </label>
        </div>
      )}

      <Button type="submit" size="lg" disabled={!canGenerate} className="mt-5 w-full">
        <Sparkles className="size-4" aria-hidden />
        {busy ? "Creating your learning map…" : "Generate learning map"}
      </Button>

      <p className="mt-3 text-center text-[11px] leading-5 text-muted-foreground">
        AceFlow reads the structure and proposes concepts and prerequisites. You can review them
        later; nothing is published automatically.
      </p>

      {failure ? (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <p className="font-medium">The learning map could not be generated.</p>
          <p className="mt-1 text-xs leading-5">{failure.message}</p>
          <p className="mt-2 text-xs leading-5 text-red-700">
            Try again. If it keeps failing, shorten the syllabus or check that the API is running.
          </p>
        </div>
      ) : null}
    </form>
  );
}
