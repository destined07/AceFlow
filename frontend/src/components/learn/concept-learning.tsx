"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Film,
  X,
} from "lucide-react";

import { CompletionToggle } from "@/components/graph-completion";
import { buttonVariants } from "@/components/ui/button";
import type { GraphOut, NodeOut } from "@/lib/api";
import type { ConceptContext } from "@/lib/graph-navigation";
import { cn } from "@/lib/utils";
import { LessonText } from "./lesson-text";
import { VideoDialog } from "./video-dialog";

type Props = {
  graph: GraphOut;
  context: ConceptContext;
  completedIds: ReadonlySet<string>;
  onToggleComplete: (id: string) => void;
  onSelect: (id: string) => void;
  onClose?: () => void;
  fullPage?: boolean;
};

const kindLabels: Record<NodeOut["kind"], string> = {
  unit: "Unit",
  topic: "Topic",
  subtopic: "Subtopic",
  concept: "Concept",
};

function RelationList({
  items,
  empty,
  onSelect,
  fullPage,
  direction,
}: {
  items: ConceptContext["prerequisites"];
  empty: string;
  onSelect: (id: string) => void;
  fullPage: boolean;
  direction: "before" | "after";
}) {
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">{empty}</p>;
  }
  return (
    <ul className="space-y-2">
      {items.map(({ edge, node }) => (
        <li key={edge.id}>
          <button
            type="button"
            onClick={() => onSelect(node.id)}
            className="group flex w-full items-start justify-between gap-3 rounded-xl border border-border bg-white px-3.5 py-3 text-left transition-colors hover:border-primary/40 hover:bg-primary/[0.03]"
          >
            <span className="min-w-0">
              <span className="block text-sm font-medium leading-5 text-foreground">
                {node.title}
              </span>
              {fullPage ? (
                <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                  {edge.rationale}
                </span>
              ) : null}
            </span>
            {direction === "before" ? (
              <ArrowLeft
                aria-hidden
                className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
              />
            ) : (
              <ArrowRight
                aria-hidden
                className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
              />
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function ConceptLearning({
  graph,
  context,
  completedIds,
  onToggleComplete,
  onSelect,
  onClose,
  fullPage = false,
}: Props) {
  const [showSubtopics, setShowSubtopics] = useState(true);
  const [videoOpen, setVideoOpen] = useState(false);
  const { node, parent, moduleNode, subtopics, prerequisites, dependents, previous, next } =
    context;
  const Heading = fullPage ? "h1" : "h2";

  return (
    <article
      aria-label="Concept learning"
      className={cn(
        "bg-card",
        fullPage ? "" : "h-full overflow-y-auto border-l border-border",
      )}
    >
      <div className={cn("mx-auto", fullPage ? "max-w-3xl px-5 pb-20 pt-10 sm:px-8" : "p-5 sm:p-6")}>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            Back to map
          </button>
        ) : null}
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {moduleNode && moduleNode.id !== node.id ? (
                <button
                  type="button"
                  onClick={() => onSelect(moduleNode.id)}
                  className="hover:text-foreground"
                >
                  {moduleNode.title}
                </button>
              ) : null}
              {moduleNode && parent && parent.id !== moduleNode.id ? (
                <>
                  <ChevronRight className="size-3" aria-hidden />
                  <button
                    type="button"
                    onClick={() => onSelect(parent.id)}
                    className="hover:text-foreground"
                  >
                    {parent.title}
                  </button>
                </>
              ) : null}
            </div>
            <div className="mt-3 flex items-center gap-2">
              <span className="size-2 rounded-full bg-primary" aria-hidden />
              <span className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
                {kindLabels[node.kind]}
              </span>
            </div>
            <Heading
              className={cn(
                "mt-2 font-semibold tracking-tight text-foreground",
                fullPage ? "text-3xl leading-tight sm:text-4xl" : "text-2xl leading-8",
              )}
            >
              {node.title}
            </Heading>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <CompletionToggle
              title={node.title}
              completed={completedIds.has(node.id)}
              onToggle={() => onToggleComplete(node.id)}
            />
            {onClose ? (
              <button
                type="button"
                aria-label="Close concept"
                onClick={onClose}
                className="rounded-lg border border-border p-1.5 text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
              >
                <X className="size-4" aria-hidden />
              </button>
            ) : null}
          </div>
        </div>

        <section className="mt-8" aria-labelledby="concept-overview">
          <h2
            id="concept-overview"
            className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground"
          >
            Overview
          </h2>
          <div className="mt-3">
            <LessonText text={node.description} />
          </div>
        </section>

        <section className="mt-6" aria-labelledby="concept-video">
          <div className="flex flex-col gap-3 rounded-xl border border-border bg-[#faf9f5] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                <Film className="size-4" aria-hidden />
              </span>
              <div>
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                  Learn this with a video
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.1em] text-muted-foreground">
                    Manim
                  </span>
                </p>
                <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                  A short animated walkthrough, planned from this concept and rendered as real
                  clips.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setVideoOpen(true)}
              className={buttonVariants({ variant: "outline", size: "sm", className: "shrink-0" })}
            >
              Generate video
            </button>
          </div>
        </section>

        {context.source ? (
          <section className="mt-8" aria-labelledby="concept-source">
            <h2
              id="concept-source"
              className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground"
            >
              From your syllabus
            </h2>
            <blockquote className="mt-3 rounded-xl border border-border bg-[#faf9f5] px-4 py-3 text-sm leading-6 text-foreground/85">
              “{context.source.quote}”
              <footer className="mt-2 text-xs text-muted-foreground">
                {graph.document?.filename ?? "Syllabus"} · page {context.source.page_number}
              </footer>
            </blockquote>
          </section>
        ) : null}

        {subtopics.length > 0 ? (
          <section className="mt-8" aria-labelledby="concept-subtopics">
            <div className="flex items-center justify-between gap-3">
              <h2
                id="concept-subtopics"
                className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground"
              >
                Subtopics
              </h2>
              <button
                type="button"
                onClick={() => setShowSubtopics((current) => !current)}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                {showSubtopics ? (
                  <>
                    Hide <ChevronUp className="size-3.5" aria-hidden />
                  </>
                ) : (
                  <>
                    Show <ChevronDown className="size-3.5" aria-hidden />
                  </>
                )}
              </button>
            </div>
            {showSubtopics ? (
              <ul className="mt-3 space-y-2">
                {subtopics.map((child) => (
                  <li key={child.id} className="flex items-center gap-2">
                    <CompletionToggle
                      title={child.title}
                      completed={completedIds.has(child.id)}
                      onToggle={() => onToggleComplete(child.id)}
                      compact
                    />
                    <button
                      type="button"
                      onClick={() => onSelect(child.id)}
                      aria-label={`Open subtopic ${child.title}`}
                      className="group flex min-w-0 flex-1 items-center justify-between gap-3 rounded-xl border border-border bg-white px-3.5 py-3 text-left transition-colors hover:border-primary/40"
                    >
                      <span className="truncate text-sm font-medium text-foreground">
                        {child.title}
                      </span>
                      <ArrowRight
                        aria-hidden
                        className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
                      />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ) : null}

        <div className="mt-8 grid gap-6 sm:grid-cols-2">
          <section aria-labelledby="concept-before">
            <h2
              id="concept-before"
              className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground"
            >
              Before this
            </h2>
            <div className="mt-3">
              <RelationList
                items={prerequisites}
                empty="Nothing comes before this."
                onSelect={onSelect}
                fullPage={fullPage}
                direction="before"
              />
            </div>
          </section>

          <section aria-labelledby="concept-after">
            <h2
              id="concept-after"
              className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground"
            >
              What comes next
            </h2>
            <div className="mt-3">
              <RelationList
                items={dependents}
                empty="Nothing depends on this yet."
                onSelect={onSelect}
                fullPage={fullPage}
                direction="after"
              />
            </div>
          </section>
        </div>

        <nav
          aria-label="Concept navigation"
          className="mt-8 flex flex-col gap-2 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-between"
        >
          {previous ? (
            <button
              type="button"
              onClick={() => onSelect(previous.id)}
              className="group flex min-w-0 items-center gap-2 text-left text-sm text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="size-4 shrink-0" aria-hidden />
              <span className="min-w-0">
                <span className="block text-[11px] uppercase tracking-[0.12em]">Previous</span>
                <span className="block truncate font-medium">{previous.title}</span>
              </span>
            </button>
          ) : (
            <span />
          )}
          {next ? (
            <button
              type="button"
              onClick={() => onSelect(next.id)}
              className="group flex min-w-0 items-center gap-2 text-right text-sm text-muted-foreground hover:text-foreground sm:text-right"
            >
              <span className="min-w-0">
                <span className="block text-[11px] uppercase tracking-[0.12em]">Next</span>
                <span className="block truncate font-medium">{next.title}</span>
              </span>
              <ArrowRight className="size-4 shrink-0" aria-hidden />
            </button>
          ) : null}
        </nav>

        {fullPage ? (
          <div className="mt-8">
            <Link
              href={`/graphs/${encodeURIComponent(graph.id)}?concept=${encodeURIComponent(node.id)}`}
              className={buttonVariants({ variant: "outline" })}
            >
              <ArrowLeft className="size-4" aria-hidden /> Back to learning map
            </Link>
          </div>
        ) : (
          <div className="mt-8">
            <Link
              href={`/learn/${encodeURIComponent(graph.id)}/${encodeURIComponent(node.id)}`}
              className={buttonVariants({ className: "w-full" })}
            >
              Open full learning page <ArrowUpRight className="size-4" aria-hidden />
            </Link>
          </div>
        )}
      </div>

      {videoOpen ? (
        <VideoDialog
          key={`${graph.id}:${node.id}`}
          graphId={graph.id}
          conceptId={node.id}
          title={node.title}
          onClose={() => setVideoOpen(false)}
        />
      ) : null}
    </article>
  );
}
