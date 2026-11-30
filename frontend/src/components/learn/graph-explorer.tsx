"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Search, X } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import { GraphCanvas } from "@/components/studio/graph-canvas";
import {
  buildGraphIndex,
  relatedIds,
  searchNodes,
  type GraphIndex,
} from "@/lib/graph-navigation";
import type { GraphOut, NodeOut } from "@/lib/api";
import { cn } from "@/lib/utils";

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

function relationButtonClass(active: boolean) {
  return cn(
    "w-full rounded-md border px-2.5 py-2 text-left text-xs transition-colors",
    active
      ? "border-primary/50 bg-primary/10 text-foreground"
      : "border-border bg-background text-muted-foreground hover:border-primary/30 hover:text-foreground",
  );
}

type DetailsProps = {
  graph: GraphOut;
  node: NodeOut;
  index: GraphIndex;
  prerequisiteIds: ReadonlySet<string>;
  dependentIds: ReadonlySet<string>;
  onSelect: (id: string) => void;
  onClose: () => void;
  compact?: boolean;
};

function ConceptDetails({
  graph,
  node,
  index,
  prerequisiteIds,
  dependentIds,
  onSelect,
  onClose,
  compact = false,
}: DetailsProps) {
  const source = node.source_span;
  const parent = node.parent_id ? index.byId.get(node.parent_id) ?? null : null;
  const moduleTitle = index.byId.get(index.moduleIds.get(node.id) ?? "")?.title ?? null;
  const subtopics = graph.nodes
    .filter((child) => child.parent_id === node.id)
    .sort((left, right) => left.order_index - right.order_index || left.title.localeCompare(right.title));

  return (
    <section
      aria-label="Concept details"
      role={compact ? "dialog" : undefined}
      aria-modal={compact ? true : undefined}
      className={cn("space-y-4", compact ? "p-1 pb-4" : "p-5")}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">
            {node.kind}
          </span>
          <h2 className="mt-2 text-lg font-semibold leading-6 tracking-tight">{node.title}</h2>
        </div>
        <button
          type="button"
          aria-label="Close details"
          onClick={onClose}
          className="rounded-md border border-border p-1.5 text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      </div>

      <p className="text-xs leading-5 text-muted-foreground">{node.description}</p>

      <dl className="space-y-1 text-[11px]">
        {parent ? (
          <div className="flex gap-2">
            <dt className="shrink-0 text-muted-foreground">Parent topic</dt>
            <dd>
              <button
                type="button"
                onClick={() => onSelect(parent.id)}
                className="text-left text-foreground underline decoration-border underline-offset-2 hover:decoration-primary"
              >
                {parent.title}
              </button>
            </dd>
          </div>
        ) : null}
        {moduleTitle && moduleTitle !== parent?.title ? (
          <div className="flex gap-2">
            <dt className="shrink-0 text-muted-foreground">Module</dt>
            <dd className="text-foreground">{moduleTitle}</dd>
          </div>
        ) : null}
      </dl>

      <div>
        <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          Subtopics
        </h3>
        <div className="mt-2 space-y-1">
          {subtopics.length === 0 ? (
            <p className="text-[11px] text-muted-foreground">No direct subtopics.</p>
          ) : (
            subtopics.map((child) => (
              <button
                key={child.id}
                type="button"
                onClick={() => onSelect(child.id)}
                className={relationButtonClass(child.id === node.id)}
                aria-label={`Focus subtopic ${child.title}`}
              >
                {child.title}
              </button>
            ))
          )}
        </div>
      </div>

      <div>
        <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          Prerequisites
        </h3>
        <div className="mt-2 space-y-1">
          {prerequisiteIds.size === 0 ? (
            <p className="text-[11px] text-muted-foreground">No direct prerequisites.</p>
          ) : (
            [...prerequisiteIds].map((id) => {
              const related = index.byId.get(id);
              if (!related) return null;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelect(id)}
                  className={relationButtonClass(id === node.id)}
                  aria-label={`Focus prerequisite ${related.title}`}
                >
                  {related.title}
                </button>
              );
            })
          )}
        </div>
      </div>

      <div>
        <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          Concepts that depend on this
        </h3>
        <div className="mt-2 space-y-1">
          {dependentIds.size === 0 ? (
            <p className="text-[11px] text-muted-foreground">Nothing depends on this yet.</p>
          ) : (
            [...dependentIds].map((id) => {
              const related = index.byId.get(id);
              if (!related) return null;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelect(id)}
                  className={relationButtonClass(id === node.id)}
                  aria-label={`Focus dependent concept ${related.title}`}
                >
                  {related.title}
                </button>
              );
            })
          )}
        </div>
      </div>

      <div className="rounded-lg border border-border bg-muted/40 p-3">
        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          Syllabus provenance
        </p>
        <p className="mt-1 text-[11px] leading-5">
          {source ? (
            <>
              {graph.document?.filename ?? "Syllabus"} · page {source.page_number}
              <span className="mt-1 block text-muted-foreground">“{source.quote}”</span>
            </>
          ) : (
            <span className="text-muted-foreground">No source quote recorded.</span>
          )}
        </p>
      </div>

      <Link
        href={`/learn/${encodeURIComponent(graph.id)}/${encodeURIComponent(node.id)}`}
        className={buttonVariants({ className: "w-full" })}
      >
        Open learning page <ArrowUpRight className="size-3.5" />
      </Link>
    </section>
  );
}

export function GraphExplorer({ graph, initialConceptId, initialModuleId }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(initialConceptId);
  const [moduleId, setModuleId] = useState<string | null>(initialModuleId);
  const [query, setQuery] = useState("");
  const [collapsedGroupIds, setCollapsedGroupIds] = useState<Set<string>>(() => new Set());
  const compact = useCompactLayout();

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

  const index = useMemo(() => buildGraphIndex(graph), [graph]);
  const modules = useMemo(
    () =>
      graph.nodes
        .filter((node) => node.kind === "unit")
        .sort((left, right) => left.order_index - right.order_index),
    [graph.nodes],
  );
  const groupIds = useMemo(
    () => graph.nodes.filter((node) => node.kind !== "concept").map((node) => node.id),
    [graph.nodes],
  );
  const allGroupsCollapsed = groupIds.length > 0 && groupIds.every((id) => collapsedGroupIds.has(id));
  const matches = useMemo(() => searchNodes(graph, query, moduleId), [graph, query, moduleId]);
  const results = useMemo(() => matches.slice(0, 12), [matches]);
  const selected = selectedId ? index.byId.get(selectedId) ?? null : null;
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

  function selectConcept(id: string | null) {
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
  }

  function clearWorkspace() {
    setSelectedId(null);
    setModuleId(null);
    setQuery("");
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-border bg-card/70 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-primary">
              Phase 2 · learning workspace
            </p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">{graph.title}</h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Explore the published syllabus structure. Select a concept to see its parent topic,
              subtopics, prerequisites, and dependents.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-primary/25 bg-primary/5 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-primary">
              published v{graph.version.version_number}
            </span>
            <Link href="/graphs" className={buttonVariants({ variant: "outline", size: "sm" })}>
              <ArrowLeft className="size-3.5" /> All graphs
            </Link>
          </div>
        </div>
        <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          {graph.document?.filename ?? "No source document"}
          {graph.document ? ` · ${graph.document.page_count} page(s)` : ""} · {graph.nodes.length}{" "}
          concepts
        </p>
      </section>

      <div
        className={cn(
          "grid items-start gap-5",
          selected && !compact
            ? "xl:grid-cols-[280px_minmax(0,1fr)_320px]"
            : "xl:grid-cols-[280px_minmax(0,1fr)]",
        )}
      >
        <aside className="space-y-4 rounded-xl border border-border bg-card/60 p-4" aria-label="Concept finder">
          <div>
            <label
              htmlFor="concept-search"
              className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground"
            >
              Search concepts
            </label>
            <div className="relative mt-2">
              <Search aria-hidden className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
              <input
                id="concept-search"
                aria-label="Search concepts"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Find a concept by name"
                className="w-full rounded-md border border-border bg-background py-2 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="module-filter"
              className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground"
            >
              Module
            </label>
            <select
              id="module-filter"
              aria-label="Filter by module"
              value={moduleId ?? ""}
              onChange={(event) => {
                const next = event.target.value || null;
                setModuleId(next);
                if (selectedId && next && index.moduleIds.get(selectedId) !== next) {
                  setSelectedId(null);
                }
              }}
              className="mt-2 w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="">All modules</option>
              {modules.map((module) => (
                <option key={module.id} value={module.id}>
                  {module.title}
                </option>
              ))}
            </select>
          </div>

          {groupIds.length > 0 ? (
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold">Topic groups</h2>
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedGroupIds(allGroupsCollapsed ? new Set() : new Set(groupIds))
                  }
                  className="font-mono text-[10px] uppercase tracking-[0.1em] text-primary hover:underline"
                >
                  {allGroupsCollapsed ? "Expand all" : "Collapse all"}
                </button>
              </div>
              <p className="mt-1 text-[11px] leading-4 text-muted-foreground">
                Use the header controls in the map to expand one group at a time.
              </p>
            </div>
          ) : null}

          {(query || moduleId || selectedId) ? (
            <Button variant="ghost" size="sm" onClick={clearWorkspace} className="w-full">
              <X className="size-3.5" /> Clear search and focus
            </Button>
          ) : null}

          <div>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-xs font-semibold">Concept index</h2>
              <span className="font-mono text-[10px] text-muted-foreground">{matches.length}</span>
            </div>
            <ul aria-label="Search results" className="mt-2 max-h-80 space-y-1 overflow-y-auto pr-1">
              {results.map((node) => (
                <li key={node.id}>
                  <button
                    type="button"
                    onClick={() => selectConcept(node.id)}
                    aria-label={`Locate ${node.title}`}
                    className={cn(
                      "w-full rounded-md border px-2.5 py-2 text-left text-xs transition-colors",
                      node.id === selectedId
                        ? "border-primary/50 bg-primary/10"
                        : "border-transparent hover:border-border hover:bg-muted/40",
                    )}
                  >
                    <span className="block truncate font-medium">{node.title}</span>
                    <span className="mt-0.5 block font-mono text-[9px] uppercase text-muted-foreground">
                      {node.kind}
                    </span>
                  </button>
                </li>
              ))}
              {results.length === 0 ? (
                <li className="rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">
                  No concepts match this search.
                </li>
              ) : null}
            </ul>
          </div>
        </aside>

        <div className="min-w-0">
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
            onPaneClick={() => setSelectedId(null)}
          />
        </div>

        {selected && !compact ? (
          <aside className="rounded-xl border border-border bg-card/60" aria-label="Concept inspector">
            <ConceptDetails
              graph={graph}
              node={selected}
              index={index}
              prerequisiteIds={prerequisiteIds}
              dependentIds={dependentIds}
              onSelect={selectConcept}
              onClose={() => setSelectedId(null)}
            />
          </aside>
        ) : null}
      </div>

      {compact && selected ? (
        <div
          className="fixed inset-0 z-50 flex items-end bg-foreground/20"
          onClick={() => setSelectedId(null)}
        >
          <div
            className="max-h-[82vh] w-full overflow-y-auto rounded-t-2xl border-t border-border bg-background shadow-lg"
            onClick={(event) => event.stopPropagation()}
          >
            <ConceptDetails
              graph={graph}
              node={selected}
              index={index}
              prerequisiteIds={prerequisiteIds}
              dependentIds={dependentIds}
              onSelect={selectConcept}
              onClose={() => setSelectedId(null)}
              compact
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
