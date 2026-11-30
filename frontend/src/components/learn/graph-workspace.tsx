"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { describeError } from "@/components/studio/types";
import { ApiError, getLearnableGraph, type GraphOut } from "@/lib/api";
import { GraphExplorer } from "./graph-explorer";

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
    getLearnableGraph(graphId)
      .then((loaded) => {
        if (active) setGraph(loaded);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        if (caught instanceof ApiError && caught.status === 401) {
          setError("Sign in to open this learning map.");
        } else if (caught instanceof ApiError && caught.status === 404) {
          setError("This learning map does not exist or is not available to your account.");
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

  if (loading) {
    return (
      <div className="mx-auto flex min-h-[60vh] w-full max-w-xl flex-col items-center justify-center px-5 text-center">
        <span className="size-8 animate-spin rounded-full border-2 border-border border-t-primary" />
        <p className="mt-4 text-sm text-muted-foreground">Drawing your learning map…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto flex min-h-[60vh] w-full max-w-xl flex-col items-center justify-center px-5 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Map unavailable</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">{error}</p>
        <Link
          href="/graphs"
          className={buttonVariants({ variant: "outline", className: "mt-6" })}
        >
          <ArrowLeft className="size-4" aria-hidden /> Back to my maps
        </Link>
      </div>
    );
  }

  if (!graph) return null;

  return (
    <GraphExplorer
      key={`${graph.id}:${initialConceptId ?? ""}:${initialModuleId ?? ""}`}
      graph={graph}
      initialConceptId={initialConceptId}
      initialModuleId={initialModuleId}
    />
  );
}
