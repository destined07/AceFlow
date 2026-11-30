"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronRight } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { ApiError, getLearnableGraph, type GraphOut } from "@/lib/api";
import { conceptContext } from "@/lib/graph-navigation";
import { useCompletion } from "@/lib/completion";
import { describeError } from "@/components/studio/types";
import { ConceptLearning } from "./concept-learning";

type Props = {
  graphId: string;
  conceptId: string;
};

export function ConceptPage({ graphId, conceptId }: Props) {
  const router = useRouter();
  const [graph, setGraph] = useState<GraphOut | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const { completedIds, toggle } = useCompletion(graphId);

  useEffect(() => {
    let active = true;
    getLearnableGraph(graphId)
      .then((loaded) => {
        if (!active) return;
        if (!conceptContext(loaded, conceptId)) {
          setError("This concept is not part of the learning map you can access.");
          return;
        }
        setGraph(loaded);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        if (caught instanceof ApiError && caught.status === 401) {
          setError("Sign in to open this concept.");
        } else if (caught instanceof ApiError && caught.status === 404) {
          setError("This concept is not available in a learning map you can access.");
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
  }, [graphId, conceptId]);

  const context = useMemo(
    () => (graph ? conceptContext(graph, conceptId) : null),
    [graph, conceptId],
  );

  function selectConcept(id: string) {
    router.push(`/learn/${encodeURIComponent(graphId)}/${encodeURIComponent(id)}`);
  }

  if (loading) {
    return (
      <div className="mx-auto flex min-h-[60vh] w-full max-w-2xl flex-col items-center justify-center px-5 text-center">
        <span className="size-8 animate-spin rounded-full border-2 border-border border-t-primary" />
        <p className="mt-4 text-sm text-muted-foreground">Opening the concept…</p>
      </div>
    );
  }

  if (error || !graph || !context) {
    return (
      <div className="mx-auto flex min-h-[60vh] w-full max-w-2xl flex-col items-center justify-center px-5 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Concept unavailable</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          {error ?? "This concept could not be found."}
        </p>
        <Link
          href={`/graphs/${encodeURIComponent(graphId)}`}
          className={buttonVariants({ variant: "outline", className: "mt-6" })}
        >
          <ArrowLeft className="size-4" aria-hidden /> Back to the learning map
        </Link>
      </div>
    );
  }

  return (
    <main className="mx-auto w-full max-w-4xl px-4 pb-12 pt-4 sm:px-8">
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-1.5 border-b border-border pb-4 text-xs text-muted-foreground"
      >
        <Link href="/graphs" className="transition-colors hover:text-foreground">
          My maps
        </Link>
        <ChevronRight className="size-3" aria-hidden />
        <Link
          href={`/graphs/${encodeURIComponent(graph.id)}?concept=${encodeURIComponent(conceptId)}`}
          className="max-w-[42ch] truncate transition-colors hover:text-foreground"
        >
          {graph.title}
        </Link>
        <ChevronRight className="size-3" aria-hidden />
        <span className="max-w-[30ch] truncate text-foreground">{context.node.title}</span>
      </nav>

      <ConceptLearning
        graph={graph}
        context={context}
        completedIds={completedIds}
        onToggleComplete={toggle}
        onSelect={selectConcept}
        fullPage
      />
    </main>
  );
}
