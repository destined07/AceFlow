"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  ApiError,
  deleteEdge,
  updateEdge,
  updateNode,
  type GraphOut,
  type NodeOut,
} from "@/lib/api";
import { cn } from "@/lib/utils";
import { describeError } from "./types";

type Props = {
  graph: GraphOut;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  onSelectEdge: (id: string) => void;
  onGraphChanged: () => void;
  readOnly: boolean;
  busy: boolean;
};

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-xs leading-5">{value}</dd>
    </div>
  );
}

function issueText(caught: unknown): string {
  if (caught instanceof ApiError && caught.issues.length > 0) {
    return caught.issues.map((issue) => `${issue.path}: ${issue.message}`).join("; ");
  }
  return describeError(caught);
}

function NodeEditor({
  graph,
  node,
  readOnly,
  busy,
  onSaved,
}: {
  graph: GraphOut;
  node: NodeOut;
  readOnly: boolean;
  busy: boolean;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(node.title);
  const [description, setDescription] = useState(node.description);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await updateNode(graph.id, node.id, { title: title.trim(), description: description.trim() });
      onSaved();
    } catch (caught) {
      setError(issueText(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Concept</h3>
        <span className="font-mono text-[10px] uppercase text-muted-foreground">{node.kind}</span>
      </div>
      <dl className="space-y-3">
        <Field label="Confidence" value={`${Math.round(node.confidence * 100)}%`} />
        <Field label="Origin" value={node.origin} />
        <Field
          label="Provenance"
          value={
            node.source_span
              ? `Page ${node.source_span.page_number}, chars ${node.source_span.char_start}–${node.source_span.char_end}: “${node.source_span.quote}”`
              : "No source span"
          }
        />
      </dl>

      <div className="space-y-3 border-t border-border pt-3">
        <label className="block text-xs text-muted-foreground">
          Node title
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={200}
            disabled={readOnly || saving || busy}
            className="mt-1 w-full rounded-md border border-border bg-muted/50 px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
          />
        </label>
        <label className="block text-xs text-muted-foreground">
          Description
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={3}
            maxLength={2000}
            disabled={readOnly || saving || busy}
            className="mt-1 w-full resize-y rounded-md border border-border bg-muted/50 px-3 py-2 text-xs leading-5 text-foreground outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
          />
        </label>
        <Button
          onClick={() => void save()}
          disabled={readOnly || saving || busy || !title.trim() || !description.trim()}
          size="sm"
        >
          {saving ? "Saving…" : "Save concept"}
        </Button>
      </div>

      {error ? (
        <p role="alert" className="rounded-md border border-red-500/30 bg-red-500/10 p-2 text-xs text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function Inspector({
  graph,
  selectedNodeId,
  selectedEdgeId,
  onSelectEdge,
  onGraphChanged,
  readOnly,
  busy,
}: Props) {
  const node = graph.nodes.find((item) => item.id === selectedNodeId) ?? null;
  const edge = graph.edges.find((item) => item.id === selectedEdgeId) ?? null;
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const names = new Map(graph.nodes.map((item) => [item.id, item.title]));
  const proposed = graph.edges.filter((item) => item.status === "proposed");

  async function reviewEdge(id: string, action: "accept" | "reject") {
    setSaving(true);
    setError(null);
    try {
      if (action === "accept") {
        await updateEdge(graph.id, id, { status: "accepted" });
      } else {
        await deleteEdge(graph.id, id);
      }
      onGraphChanged();
    } catch (caught) {
      setError(issueText(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-xl border border-border bg-card/70 p-5" aria-label="Inspection panel">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-primary">04 · review</p>
          <h2 className="mt-1 text-lg font-semibold tracking-tight">Inspection</h2>
        </div>
        <span className="rounded-full border border-accent/30 bg-accent/10 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.14em] text-accent">
          untrusted model output
        </span>
      </div>

      {readOnly ? (
        <p className="mt-4 rounded-md border border-primary/25 bg-primary/5 p-2 text-xs text-primary">
          Published versions are immutable. Create a draft to edit nodes or prerequisites.
        </p>
      ) : null}

      {node ? (
        <NodeEditor
          key={node.id}
          graph={graph}
          node={node}
          readOnly={readOnly}
          busy={busy}
          onSaved={onGraphChanged}
        />
      ) : edge ? (
        <div className="mt-5 space-y-4">
          <h3 className="text-sm font-semibold">Prerequisite</h3>
          <dl className="space-y-3">
            <Field
              label="Relationship"
              value={`${names.get(edge.prerequisite_node_id) ?? edge.prerequisite_node_id} → ${names.get(edge.dependent_node_id) ?? edge.dependent_node_id}`}
            />
            <Field label="Rationale" value={edge.rationale} />
            <Field label="Status" value={edge.status.toUpperCase()} />
            <Field label="Confidence" value={`${Math.round(edge.confidence * 100)}%`} />
            <Field label="Origin" value={edge.origin} />
            <Field
              label="Provenance"
              value={
                edge.source_span
                  ? `Page ${edge.source_span.page_number}: “${edge.source_span.quote}”`
                  : "No source span"
              }
            />
          </dl>
          {edge.status === "proposed" && !readOnly ? (
            <div className="flex flex-wrap gap-2 border-t border-border pt-3">
              <Button size="sm" onClick={() => void reviewEdge(edge.id, "accept")} disabled={saving || busy}>
                Accept prerequisite
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void reviewEdge(edge.id, "reject")}
                disabled={saving || busy}
              >
                Reject & remove
              </Button>
            </div>
          ) : null}
        </div>
      ) : (
        <p className="mt-5 rounded-lg border border-dashed border-border bg-muted/50 p-4 text-xs leading-5 text-muted-foreground">
          Select a concept or a prerequisite in the canvas to inspect its rationale, origin, and
          provenance.
        </p>
      )}

      <div className="mt-5 border-t border-border pt-4">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-xs font-semibold">Prerequisite review queue</h3>
          <span className="font-mono text-[10px] text-accent">{proposed.length} proposed</span>
        </div>
        {proposed.length === 0 ? (
          <p className="mt-2 text-[11px] text-muted-foreground">No proposed prerequisites left to review.</p>
        ) : (
          <ul className="mt-2 space-y-1">
            {proposed.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    onSelectEdge(item.id);
                  }}
                  className={cn(
                    "w-full rounded-md border px-2 py-2 text-left text-[11px] leading-4 transition-colors hover:border-accent/40",
                    item.id === selectedEdgeId
                      ? "border-accent/50 bg-accent/10 text-foreground"
                      : "border-border text-muted-foreground",
                  )}
                >
                  Review: {names.get(item.prerequisite_node_id) ?? item.prerequisite_node_id} →{" "}
                  {names.get(item.dependent_node_id) ?? item.dependent_node_id}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error ? (
        <p role="alert" className="mt-3 rounded-md border border-red-500/30 bg-red-500/10 p-2 text-xs text-red-700">
          {error}
        </p>
      ) : null}
    </section>
  );
}
