"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Search, Settings2, X } from "lucide-react";

import { GraphCanvas } from "@/components/studio/graph-canvas";
import { buttonVariants } from "@/components/ui/button";
import { useCompletion } from "@/lib/completion";
import {
  buildGraphIndex,
  conceptContext,
  relatedIds,
  searchNodes,
} from "@/lib/graph-navigation";
import type { GraphOut } from "@/lib/api";
import { cn } from "@/lib/utils";
import { ConceptLearning } from "./concept-learning";

type Props = {
  graph: GraphOut;
  initialConceptId: string | null;
  initialModuleId: string | null;
};

function useCompactLayout() {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 1023px)");
    const update = () => setCompact(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return compact;
}

export function GraphExplorer({ graph, initialConceptId, initialModuleId }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(initialConceptId);
  const [moduleId, setModuleId] = useState<string | null>(initialModuleId);
  const [query, setQuery] = useState("");
  const [collapsedGroupIds, setCollapsedGroupIds] = useState<Set<string>>(() => new Set());
  const compact = useCompactLayout();
  const { completedIds, toggle } = useCompletion(graph.id);

  const index = useMemo(() => buildGraphIndex(graph), [graph]);
  const modules = useMemo(
    () =>
      graph.nodes
        .filter((node) => node.kind === "unit")
        .sort((left, right) => left.order_index - right.order_index),
    [graph.nodes],
  );
  const conceptCount = useMemo(
    () => graph.nodes.filter((node) => node.kind === "concept").length,
    [graph.nodes],
  );
  const matches = useMemo(() => searchNodes(graph, query, moduleId), [graph, query, moduleId]);
  const results = useMemo(() => matches.slice(0, 8), [matches]);
  const selected = selectedId ? index.byId.get(selectedId) ?? null : null;
  const context = useMemo(() => conceptContext(graph, selectedId), [graph, selectedId]);
  const { prerequisiteIds, dependentIds, relatedIds: highlighted } = useMemo(
    () => relatedIds(graph, selectedId),
    [graph, selectedId],
  );

  const visibleNodeIds = useMemo(() => {
    if (!moduleId) return undefined;
    return new Set(
      graph.nodes.filter((node) => index.moduleIds.get(node.id) === moduleId).map((node) => node.id),
    );
  }, [graph, index, moduleId]);

  const dimmedNodeIds = useMemo(() => {
    if (!query.trim()) return undefined;
    const matchIds = new Set(matches.map((node) => node.id));
    const dimmed = new Set<string>();
    for (const node of graph.nodes) {
      if (visibleNodeIds && !visibleNodeIds.has(node.id)) continue;
      if (matchIds.has(node.id) || highlighted.has(node.id) || node.id === selectedId) continue;
      dimmed.add(node.id);
    }
    return dimmed;
  }, [graph, highlighted, matches, query, selectedId, visibleNodeIds]);

  const toggleGroup = useCallback((id: string) => {
    setCollapsedGroupIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const selectConcept = useCallback(
    (id: string | null) => {
      setSelectedId(id);
      if (id && moduleId && index.moduleIds.get(id) !== moduleId) setModuleId(null);
      if (!id || collapsedGroupIds.size === 0) return;
      setCollapsedGroupIds((current) => {
        const next = new Set(current);
        const seen = new Set<string>([id]);
        let cursor = index.byId.get(id)?.parent_id ?? null;
        while (cursor && !seen.has(cursor)) {
          next.delete(cursor);
          seen.add(cursor);
          cursor = index.byId.get(cursor)?.parent_id ?? null;
        }
        return next;
      });
    },
    [collapsedGroupIds.size, index, moduleId],
  );

  useEffect(() => {
    const url = new URL(window.location.href);
    if (selectedId) url.searchParams.set("concept", selectedId);
    else url.searchParams.delete("concept");
    if (moduleId) url.searchParams.set("module", moduleId);
    else url.searchParams.delete("module");
    window.history.replaceState(null, "", url);
  }, [selectedId, moduleId]);

  useEffect(() => {
    if (!selectedId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedId(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedId]);

  const isDraft = graph.version.status === "draft";

  return (
    <div className="flex min-h-[calc(100dvh-4.25rem)] flex-col">
      <header className="border-b border-border bg-card/85">
        <div className="mx-auto flex w-full max-w-[1600px] flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
          <Link
            href="/graphs"
            aria-label="Back to my maps"
            className="grid size-9 shrink-0 place-items-center rounded-full border border-border bg-white text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden />
          </Link>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-lg font-semibold tracking-tight sm:text-xl">
                {graph.title}
              </h1>
              {isDraft ? (
                <span className="shrink-0 rounded-full bg-accent/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.12em] text-accent">
                  Draft
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {conceptCount} concepts
              {graph.document ? ` · ${graph.document.filename}` : ""}
            </p>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {modules.length > 1 ? (
              <label className="sr-only" htmlFor="unit-filter">
                Filter by unit
              </label>
            ) : null}
            {modules.length > 1 ? (
              <select
                id="unit-filter"
                aria-label="Filter by unit"
                value={moduleId ?? ""}
                onChange={(event) => {
                  const next = event.target.value || null;
                  setModuleId(next);
                  if (selectedId && next && index.moduleIds.get(selectedId) !== next) {
                    setSelectedId(null);
                  }
                }}
                className="rounded-full border border-border bg-white px-3 py-2 text-xs text-foreground outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="">All units</option>
                {modules.map((module) => (
                  <option key={module.id} value={module.id}>
                    {module.title}
                  </option>
                ))}
              </select>
            ) : null}

            <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
              <Search
                aria-hidden
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <input
                aria-label="Search concepts"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Find a concept"
                className="w-full rounded-full border border-border bg-white py-2 pl-9 pr-8 text-sm outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-ring"
              />
              {query ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              ) : null}
              {query.trim() ? (
                <div className="absolute left-0 right-0 top-full z-30 mt-2 overflow-hidden rounded-xl border border-border bg-card shadow-[0_18px_50px_rgba(20,32,27,0.14)]">
                  <ul aria-label="Search results" className="max-h-72 overflow-y-auto p-1.5">
                    {results.map((node) => (
                      <li key={node.id}>
                        <button
                          type="button"
                          aria-label={`Locate ${node.title}`}
                          onClick={() => {
                            selectConcept(node.id);
                            setQuery("");
                          }}
                          className="w-full rounded-lg px-3 py-2 text-left text-sm text-foreground transition-colors hover:bg-muted"
                        >
                          <span className="block truncate font-medium">{node.title}</span>
                          <span className="mt-0.5 block text-[11px] capitalize text-muted-foreground">
                            {node.kind}
                          </span>
                        </button>
                      </li>
                    ))}
                    {results.length === 0 ? (
                      <li className="px-3 py-4 text-center text-xs text-muted-foreground">
                        No concepts match “{query}”.
                      </li>
                    ) : null}
                  </ul>
                </div>
              ) : null}
            </div>

            {isDraft ? (
              <Link
                href={`/studio/review/${encodeURIComponent(graph.id)}`}
                className={buttonVariants({ variant: "outline", size: "sm", className: "shrink-0" })}
              >
                <Settings2 className="size-3.5" aria-hidden />
                Review
              </Link>
            ) : null}
          </div>
        </div>
      </header>

      <div
        className={cn(
          "grid min-h-0 flex-1",
          selected && context && !compact
            ? "lg:grid-cols-[minmax(0,1fr)_400px]"
            : "grid-cols-1",
        )}
      >
        <div className="relative min-h-[560px] lg:min-h-0">
          <GraphCanvas
            graph={graph}
            selectedNodeId={selectedId}
            onSelectNode={selectConcept}
            explore
            prerequisiteIds={prerequisiteIds}
            dependentIds={dependentIds}
            dimmedNodeIds={dimmedNodeIds}
            visibleNodeIds={visibleNodeIds}
            collapsedGroupIds={collapsedGroupIds}
            onToggleGroup={toggleGroup}
            completedIds={completedIds}
            onToggleComplete={toggle}
            onPaneClick={() => setSelectedId(null)}
          />

          <div className="pointer-events-none absolute bottom-4 left-4 hidden items-center gap-4 rounded-full border border-border bg-white/90 px-3.5 py-2 text-[11px] text-muted-foreground shadow-sm backdrop-blur sm:flex">
            <span className="flex items-center gap-1.5">
              <span className="h-px w-4 bg-[#c7d4cb]" /> contains
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-px w-4 border-t border-dashed border-primary" /> comes before
            </span>
          </div>

          {!selected ? (
            <p className="pointer-events-none absolute bottom-4 left-1/2 hidden -translate-x-1/2 rounded-full border border-border bg-white/90 px-3.5 py-2 text-[11px] text-muted-foreground shadow-sm backdrop-blur sm:block">
              Select any box to start learning
            </p>
          ) : null}
        </div>

        {selected && context && !compact ? (
          <ConceptLearning
            graph={graph}
            context={context}
            completedIds={completedIds}
            onToggleComplete={toggle}
            onSelect={selectConcept}
            onClose={() => setSelectedId(null)}
          />
        ) : null}
      </div>

      {compact && selected && context ? (
        <div
          className="fixed inset-0 z-50 flex items-end bg-foreground/20 backdrop-blur-[1px]"
          onClick={() => setSelectedId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Concept learning"
            className="max-h-[88dvh] w-full overflow-y-auto rounded-t-3xl bg-card shadow-[0_-20px_60px_rgba(20,32,27,0.18)]"
            onClick={(event) => event.stopPropagation()}
          >
            <ConceptLearning
              graph={graph}
              context={context}
              completedIds={completedIds}
              onToggleComplete={toggle}
              onSelect={selectConcept}
              onClose={() => setSelectedId(null)}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
