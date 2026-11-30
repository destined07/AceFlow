"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { ApiError, getGraph, type GraphOut } from "@/lib/api";
import { describeError } from "./types";
import { GraphCanvas } from "./graph-canvas";
import { Inspector } from "./inspector";
import { ValidationPanel } from "./validation-panel";

type Props = {
  graphId: string;
};

async function readGraph(graphId: string): Promise<{ graph?: GraphOut; error?: string }> {
  try {
    return { graph: await getGraph(graphId) };
  } catch (caught: unknown) {
    if (caught instanceof ApiError && caught.status === 401) {
      return { error: "Sign in to review this learning map." };
    }
    if (caught instanceof ApiError && caught.status === 404) {
      return { error: "This learning map is not available to your account." };
    }
    return { error: describeError(caught) };
  }
}

export function GraphReview({ graphId }: Props) {
  const [graph, setGraph] = useState<GraphOut | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void readGraph(graphId).then((result) => {
      if (!active) return;
      if (result.graph) {
        setGraph(result.graph);
        setError(null);
      } else {
        setError(result.error ?? "This map could not be loaded.");
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [graphId]);

  async function handleGraphChange(updated?: GraphOut) {
    if (updated) {
      setGraph(updated);
      return;
    }
    const result = await readGraph(graphId);
    if (result.graph) {
      setGraph(result.graph);
      setError(null);
    } else {
      setError(result.error ?? "This map could not be loaded.");
    }
  }

  if (loading) {
    return (
      <div className="mx-auto flex min-h-[60vh] w-full max-w-xl flex-col items-center justify-center px-5">
        <span className="size-8 animate-spin rounded-full border-2 border-border border-t-primary" />
        <p className="mt-4 text-sm text-muted-foreground">Opening review tools…</p>
      </div>
    );
  }

  if (error || !graph) {
    return (
      <div className="mx-auto flex min-h-[60vh] w-full max-w-xl flex-col items-center justify-center px-5 text-center">
        <Compass className="size-8 text-muted-foreground" aria-hidden />
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">Review unavailable</h1>
        <p className="mt-2 text-sm text-muted-foreground">{error ?? "This map could not be loaded."}</p>
        <Link href="/studio" className={buttonVariants({ variant: "outline", className: "mt-6" })}>
          <ArrowLeft className="size-4" aria-hidden /> Back to the workspace
        </Link>
      </div>
    );
  }

  const readOnly = graph.version.status === "published" || graph.status !== "draft";

  return (
    <main className="mx-auto w-full max-w-[1500px] px-4 pb-16 pt-6 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link
            href={`/graphs/${encodeURIComponent(graph.id)}`}
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" aria-hidden /> Back to learning map
          </Link>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">Review &amp; publish</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {graph.title} · version {graph.version.version_number} ·{" "}
            <span className="capitalize">{graph.version.status}</span>
          </p>
        </div>
        <p className="max-w-md rounded-xl border border-accent/20 bg-accent/5 px-3 py-2 text-xs leading-5 text-accent">
          AI output is a proposal. Accept or reject prerequisites, validate the structure, then
          publish the version learners will see.
        </p>
      </header>

      <div className="mt-6 grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <GraphCanvas
          graph={graph}
          selectedNodeId={selectedNodeId}
          onSelectNode={(id) => {
            setSelectedNodeId(id);
            setSelectedEdgeId(null);
          }}
          onSelectEdge={(id) => {
            setSelectedEdgeId(id);
            setSelectedNodeId(null);
          }}
          className="h-[620px] overflow-hidden rounded-2xl border border-border"
        />
        <div className="space-y-4">
          <Inspector
            key={`${selectedNodeId ?? "node"}:${selectedEdgeId ?? "edge"}`}
            graph={graph}
            selectedNodeId={selectedNodeId}
            selectedEdgeId={selectedEdgeId}
            onSelectEdge={(id) => {
              setSelectedEdgeId(id);
              setSelectedNodeId(null);
            }}
            onGraphChanged={() => void handleGraphChange()}
            readOnly={readOnly}
            busy={false}
          />
          <ValidationPanel
            graph={graph}
            onGraphChanged={(updated) => void handleGraphChange(updated)}
            busy={false}
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span>{graph.nodes.length} nodes</span>
        <span>{graph.edges.length} relationships</span>
        <span>{graph.validation.valid ? "valid shape" : `${graph.validation.issues.length} issues`}</span>
      </div>
    </main>
  );
}
