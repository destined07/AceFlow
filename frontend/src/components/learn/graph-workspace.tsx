"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { describeError } from "@/components/studio/types";
import { ApiError, getPublishedGraph, type GraphOut } from "@/lib/api";
import { GraphExplorer } from "./graph-explorer";
import { WorkspaceNav } from "./workspace-nav";

type Props = {
  graphId: string;
  initialConceptId: string | null;
  initialModuleId: string | null;
};

export function GraphWorkspace({ graphId, initialConceptId, initialModuleId }: Props) {
  const [graph, setGraph] = useState<GraphOut | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    getPublishedGraph(graphId)
      .then((loaded) => {
        if (active) setGraph(loaded);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        if (caught instanceof ApiError && caught.status === 404) {
          setError("This graph has no published version you can access.");
        } else if (caught instanceof ApiError && caught.status === 401) {
          setError("Sign in to open this graph.");
        } else {
          setError(describeError(caught));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [graphId]);

  return (
    <div className="mx-auto w-full max-w-[1600px] px-5 pb-16 pt-6 sm:px-8">
      <WorkspaceNav active="graphs" />

      <div className="mt-10">
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading published graph…</p>
        ) : null}

        {error ? (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-6">
            <h1 className="text-xl font-semibold">Graph unavailable</h1>
            <p className="mt-2 text-sm text-red-100">{error}</p>
            <Link
              href="/graphs"
              className={buttonVariants({ variant: "outline", size: "sm", className: "mt-4" })}
            >
              Back to graphs
            </Link>
          </div>
        ) : null}

        {graph ? (
          <GraphExplorer
            key={`${initialConceptId ?? ""}:${initialModuleId ?? ""}`}
            graph={graph}
            initialConceptId={initialConceptId}
            initialModuleId={initialModuleId}
          />
        ) : null}
      </div>
    </div>
  );
}
