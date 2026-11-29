"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, ChevronLeft, ChevronRight, FileText, GitBranch } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { ApiError, getConceptDetail, type ConceptDetail, type ConceptSummary } from "@/lib/api";
import { describeError } from "@/components/studio/types";
import { cn } from "@/lib/utils";
import { WorkspaceNav } from "./workspace-nav";

type Props = {
  graphId: string;
  conceptId: string;
};

function conceptHref(graphId: string, id: string) {
  return `/learn/${encodeURIComponent(graphId)}/${encodeURIComponent(id)}`;
}

function SummaryLink({
  graphId,
  node,
  label,
}: {
  graphId: string;
  node: ConceptSummary;
  label?: string;
}) {
  return (
    <Link
      href={conceptHref(graphId, node.id)}
      aria-label={label ? `${label}: ${node.title}` : node.title}
      className="group flex items-start justify-between gap-3 rounded-lg border border-border bg-black/20 p-3 transition-colors hover:border-primary/40 hover:bg-primary/5"
    >
      <span>
        <span className="block text-sm font-medium">{node.title}</span>
        <span className="mt-0.5 block font-mono text-[9px] uppercase text-muted-foreground">
          {node.kind}
        </span>
      </span>
      <ArrowUpRight aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />
    </Link>
  );
}

export function ConceptPage({ graphId, conceptId }: Props) {
  const [detail, setDetail] = useState<ConceptDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    getConceptDetail(graphId, conceptId)
      .then((loaded) => {
        if (active) setDetail(loaded);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        if (caught instanceof ApiError && caught.status === 404) {
          setError("This concept is not available in a published graph you can access.");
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

  return (
    <div className="mx-auto w-full max-w-[1400px] px-5 pb-16 pt-6 sm:px-8">
      <WorkspaceNav active="graphs" />

      <nav aria-label="Breadcrumb" className="mt-8 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Link href="/graphs" className="hover:text-foreground">
          Graphs
        </Link>
        <span aria-hidden>/</span>
        <Link href={`/graphs/${encodeURIComponent(graphId)}`} className="hover:text-foreground">
          {detail?.graph_title ?? "Published graph"}
        </Link>
        <span aria-hidden>/</span>
        <span className="text-foreground">{detail?.concept.title ?? "Concept"}</span>
      </nav>

      {loading ? (
        <p className="mt-10 text-sm text-muted-foreground">Loading concept…</p>
      ) : null}

      {error ? (
        <div className="mt-10 rounded-xl border border-red-500/30 bg-red-500/10 p-6">
          <h1 className="text-xl font-semibold">Concept unavailable</h1>
          <p className="mt-2 text-sm text-red-100">{error}</p>
          <Link
            href="/graphs"
            className={buttonVariants({ variant: "outline", size: "sm", className: "mt-4" })}
          >
            <ArrowLeft className="size-3.5" /> Back to graphs
          </Link>
        </div>
      ) : null}

      {detail ? (
        <div className="mt-8 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
          <article className="min-w-0 space-y-8">
            <header>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-primary/25 bg-primary/10 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-primary">
                  {detail.concept.kind}
                </span>
                {detail.module ? (
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                    {detail.module.title}
                  </span>
                ) : null}
              </div>
              <h1 className="mt-4 max-w-3xl text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
                {detail.concept.title}
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-7 text-muted-foreground">
                {detail.concept.description}
              </p>
              <p className="mt-3 text-xs text-muted-foreground">
                Published v{detail.version.version_number} · node {detail.module_position} of{" "}
                {detail.module_size} in this module · {detail.graph_node_count} concepts in the graph
              </p>
            </header>

            <section aria-labelledby="syllabus-source" className="rounded-xl border border-border bg-card/70 p-6">
              <div className="flex items-center gap-2">
                <FileText aria-hidden className="size-4 text-primary" />
                <h2 id="syllabus-source" className="text-sm font-semibold">
                  Syllabus source
                </h2>
              </div>
              <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                {detail.document?.filename ?? "Source document"}
                {detail.concept.source_span
                  ? ` · page ${detail.concept.source_span.page_number}`
                  : ""}
              </p>
              {detail.concept.source_span ? (
                <blockquote className="mt-3 max-w-2xl border-l-2 border-primary/40 pl-4 text-sm leading-7 text-foreground/90">
                  “{detail.concept.source_span.quote}”
                </blockquote>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">No source quote was recorded for this node.</p>
              )}
            </section>

            <section aria-labelledby="learning-context">
              <h2 id="learning-context" className="text-lg font-semibold tracking-tight">
                Learning context
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-7 text-muted-foreground">
                AceFlow shows the structure recorded in the syllabus. The description and source
                quote above are the available context; no lesson content is invented here.
              </p>

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-border bg-card/60 p-4">
                  <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                    Prerequisites
                  </h3>
                  <div className="mt-3 space-y-2">
                    {detail.prerequisites.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No direct prerequisites.</p>
                    ) : (
                      detail.prerequisites.map((item) => (
                        <div key={item.edge_id} className="space-y-2">
                          <SummaryLink graphId={graphId} node={item.concept} label="Prerequisite" />
                          <p className="px-1 text-[11px] leading-5 text-muted-foreground">
                            {item.rationale}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-card/60 p-4">
                  <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                    Concepts that depend on this
                  </h3>
                  <div className="mt-3 space-y-2">
                    {detail.dependents.length === 0 ? (
                      <p className="text-xs text-muted-foreground">Nothing depends on this concept yet.</p>
                    ) : (
                      detail.dependents.map((item) => (
                        <div key={item.edge_id} className="space-y-2">
                          <SummaryLink graphId={graphId} node={item.concept} label="Dependent concept" />
                          <p className="px-1 text-[11px] leading-5 text-muted-foreground">
                            {item.rationale}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </section>

            <section aria-labelledby="graph-position" className="rounded-xl border border-border bg-card/60 p-6">
              <div className="flex items-center gap-2">
                <GitBranch aria-hidden className="size-4 text-primary" />
                <h2 id="graph-position" className="text-sm font-semibold">
                  Position in the graph
                </h2>
              </div>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                {detail.module ? `Concepts and structure in ${detail.module.title}.` : "Concepts in this graph."}
              </p>
              <ol className="mt-4 space-y-1">
                {detail.module_concepts.map((node, index) => (
                  <li key={node.id}>
                    <Link
                      href={conceptHref(graphId, node.id)}
                      aria-current={node.id === detail.concept.id ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
                        node.id === detail.concept.id
                          ? "bg-primary/10 text-foreground"
                          : "text-muted-foreground hover:bg-muted/40 hover:text-foreground",
                      )}
                    >
                      <span className="w-5 font-mono text-[10px] text-muted-foreground">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{node.title}</span>
                      {node.id === detail.concept.id ? (
                        <span className="font-mono text-[9px] uppercase text-primary">here</span>
                      ) : null}
                    </Link>
                  </li>
                ))}
              </ol>
            </section>
          </article>

          <aside className="space-y-4 lg:sticky lg:top-6" aria-label="Concept navigation">
            <section className="rounded-xl border border-border bg-card/70 p-5">
              <h2 className="text-sm font-semibold">Navigate</h2>
              <div className="mt-3 space-y-2">
                <Link
                  href={`/graphs/${encodeURIComponent(graphId)}?concept=${encodeURIComponent(conceptId)}`}
                  className={buttonVariants({
                    variant: "outline",
                    className: "w-full justify-start",
                  })}
                >
                  <ArrowLeft className="size-3.5" /> Back to graph
                </Link>
                {detail.previous ? (
                  <Link
                    href={conceptHref(graphId, detail.previous.id)}
                    className={buttonVariants({
                      variant: "ghost",
                      className: "w-full justify-start",
                    })}
                  >
                    <ChevronLeft className="size-3.5" /> Previous: {detail.previous.title}
                  </Link>
                ) : null}
                {detail.next ? (
                  <Link
                    href={conceptHref(graphId, detail.next.id)}
                    className={buttonVariants({
                      variant: "ghost",
                      className: "w-full justify-start",
                    })}
                  >
                    <ChevronRight className="size-3.5" /> Next: {detail.next.title}
                  </Link>
                ) : null}
              </div>
            </section>

            <section className="rounded-xl border border-border bg-card/60 p-5">
              <h2 className="text-xs font-semibold">Open another related concept</h2>
              <div className="mt-3 space-y-2">
                {[...detail.prerequisites, ...detail.dependents]
                  .filter((item, index, all) => all.findIndex((other) => other.concept.id === item.concept.id) === index)
                  .slice(0, 6)
                  .map((item) => (
                    <SummaryLink key={item.edge_id} graphId={graphId} node={item.concept} />
                  ))}
                {detail.prerequisites.length + detail.dependents.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No related concepts to open.</p>
                ) : null}
              </div>
            </section>
          </aside>
        </div>
      ) : null}
    </div>
  );
}
