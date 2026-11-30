"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  ApiError,
  createDraft,
  publishGraph,
  validateGraph,
  type GraphOut,
  type ValidationOut,
} from "@/lib/api";
import { cn } from "@/lib/utils";
import { describeError } from "./types";

type Props = {
  graph: GraphOut;
  onGraphChanged: (graph: GraphOut) => void;
  busy: boolean;
};

export function ValidationPanel({ graph, onGraphChanged, busy }: Props) {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const published = graph.version.status === "published";
  const proposed = graph.edges.filter((edge) => edge.status === "proposed");
  const blockedReasons: string[] = [];
  if (published) blockedReasons.push("This version is published and immutable.");
  if (!graph.validation.valid) blockedReasons.push("Resolve the validation issues below.");
  if (proposed.length > 0) blockedReasons.push(`Review ${proposed.length} proposed prerequisite(s).`);
  if (graph.status === "archived") blockedReasons.push("This graph is archived.");

  function issuesFrom(caught: unknown): string | null {
    if (caught instanceof ApiError && caught.issues.length > 0) {
      return caught.issues.map((issue) => `${issue.code} · ${issue.path}: ${issue.message}`).join("\n");
    }
    return describeError(caught);
  }

  async function validate() {
    setRunning(true);
    setError(null);
    try {
      const result: ValidationOut = await validateGraph(graph.id);
      onGraphChanged({ ...graph, validation: result });
    } catch (caught) {
      setError(issuesFrom(caught));
    } finally {
      setRunning(false);
    }
  }

  async function publish() {
    setRunning(true);
    setError(null);
    try {
      const updated = await publishGraph(graph.id);
      onGraphChanged(updated);
    } catch (caught) {
      setError(issuesFrom(caught));
    } finally {
      setRunning(false);
    }
  }

  async function draft() {
    setRunning(true);
    setError(null);
    try {
      const updated = await createDraft(graph.id);
      onGraphChanged(updated);
    } catch (caught) {
      setError(issuesFrom(caught));
    } finally {
      setRunning(false);
    }
  }

  return (
    <section className="rounded-xl border border-border bg-card/70 p-5" aria-label="Validation and publishing">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-primary">05 · gate</p>
          <h2 className="mt-1 text-lg font-semibold tracking-tight">Validation & publish</h2>
        </div>
        <span
          className={cn(
            "rounded-full border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.14em]",
            graph.validation.valid
              ? "border-primary/30 bg-primary/10 text-primary"
              : "border-red-500/40 bg-red-500/10 text-red-700",
          )}
        >
          {graph.validation.valid ? "valid shape" : `${graph.validation.issues.length} issues`}
        </span>
      </div>

      <div className="mt-5 space-y-2">
        <Button variant="outline" onClick={() => void validate()} disabled={running || busy || published} className="w-full">
          {running ? "Checking…" : "Run validation"}
        </Button>
        <Button
          onClick={() => void publish()}
          disabled={running || busy || blockedReasons.length > 0}
          className="w-full"
        >
          {running ? "Publishing…" : `Publish graph (v${graph.version.version_number})`}
        </Button>
        {published ? (
          <Button variant="outline" onClick={() => void draft()} disabled={running || busy} className="w-full">
            {running ? "Creating…" : "Create draft"}
          </Button>
        ) : null}
      </div>

      {published ? (
        <p className="mt-4 rounded-md border border-primary/25 bg-primary/5 p-3 text-xs leading-5 text-primary">
          Published v{graph.version.version_number} is immutable. Create a draft to make further
          edits; the published version will stay unchanged.
        </p>
      ) : null}

      {blockedReasons.length > 0 && !published ? (
        <ul className="mt-4 space-y-1 text-xs text-accent">
          {blockedReasons.map((reason) => (
            <li key={reason}>• {reason}</li>
          ))}
        </ul>
      ) : null}

      <div className="mt-5 border-t border-border pt-4">
        <h3 className="text-xs font-semibold">Validation issues</h3>
        {graph.validation.issues.length === 0 ? (
          <p className="mt-2 text-[11px] text-muted-foreground">
            No deterministic issues reported. Publishing still requires every prerequisite to be
            reviewed.
          </p>
        ) : (
          <ul className="mt-2 max-h-64 space-y-2 overflow-y-auto pr-1">
            {graph.validation.issues.map((issue, index) => (
              <li
                key={`${issue.code}-${issue.path}-${index}`}
                className="rounded-md border border-red-500/25 bg-red-500/5 p-2 text-[11px]"
              >
                <p className="font-mono text-red-700">{issue.code}</p>
                <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">{issue.path}</p>
                <p className="mt-1 leading-4 text-foreground">{issue.message}</p>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error ? (
        <pre role="alert" className="mt-4 max-h-40 overflow-auto whitespace-pre-wrap rounded-md border border-red-500/30 bg-red-500/10 p-2 font-mono text-[11px] text-red-700">
          {error}
        </pre>
      ) : null}
    </section>
  );
}
