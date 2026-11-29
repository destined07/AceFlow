"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Search, X } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import { GraphCanvas } from "@/components/studio/graph-canvas";
import { buildGraphIndex, relatedIds, searchNodes } from "@/lib/graph-navigation";
import type { GraphOut } from "@/lib/api";
import { cn } from "@/lib/utils";

type Props = {
  graph: GraphOut;
  initialConceptId: string | null;
  initialModuleId: string | null;
};

function relationButtonClass(active: boolean) {
  return cn(
    "w-full rounded-md border px-2.5 py-2 text-left text-xs transition-colors",
    active
      ? "border-primary/50 bg-primary/10 text-foreground"
      : "border-border bg-black/20 text-muted-foreground hover:border-primary/30 hover:text-foreground",
  );
}

export function GraphExplorer({ graph, initialConceptId, initialModuleId }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(initialConceptId);
  const [moduleId, setModuleId] = useState<string | null>(initialModuleId);
  const [query, setQuery] = useState("");

  useEffect(() => {
    const url = new URL(window.location.href);
    if (selectedId) url.searchParams.set("concept", selectedId);
    else url.searchParams.delete("concept");
    if (moduleId) url.searchParams.set("module", moduleId);
    else url.searchParams.delete("module");
    window.history.replaceState(null, "", url);
  }, [selectedId, moduleId]);

  const index = useMemo(() => buildGraphIndex(graph), [graph]);
  const modules = useMemo(
    () =>
      graph.nodes
        .filter((node) => node.kind === "unit")
        .sort((left, right) => left.order_index - right.order_index),
    [graph.nodes],
  );
  const matches = useMemo(
    () => searchNodes(graph, query, moduleId),
    [graph, query, moduleId],
  );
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

  function selectConcept(id: string | null) {
    setSelectedId(id);
    if (id && moduleId && index.moduleIds.get(id) !== moduleId) setModuleId(null);
  }

  function clearWorkspace() {
    setSelectedId(null);
    setModuleId(null);
    setQuery("");
  }

  const source = selected?.source_span;
  const moduleTitle = selected
    ? index.byId.get(index.moduleIds.get(selected.id) ?? "")?.title ?? null
    : null;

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
              Explore the published syllabus structure. Select a concept to see what it builds on,
              what depends on it, and where it came from.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-primary/25 bg-primary/10 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-primary">
              published v{graph.version.version_number}
            </span>
            <Link
              href="/graphs"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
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

      <div className="grid items-start gap-5 xl:grid-cols-[300px_minmax(0,1fr)_330px]">
        <aside className="space-y-4 rounded-xl border border-border bg-card/60 p-4" aria-label="Concept finder">
          <div>
            <label htmlFor="concept-search" className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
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
                className="w-full rounded-md border border-border bg-black/25 py-2 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
          </div>

          <div>
            <label htmlFor="module-filter" className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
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
              className="mt-2 w-full rounded-md border border-border bg-black/25 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="">All modules</option>
              {modules.map((module) => (
                <option key={module.id} value={module.id}>
                  {module.title}
                </option>
              ))}
            </select>
          </div>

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
                    onClick={() => {
                      setModuleId(index.moduleIds.get(node.id) ?? null);
                      setSelectedId(node.id);
                    }}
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
            onSelectNode={setSelectedId}
            explore
            prerequisiteIds={prerequisiteIds}
            dependentIds={dependentIds}
            dimmedNodeIds={dimmedNodeIds}
            visibleNodeIds={visibleNodeIds}
          />
        </div>

        <aside className="space-y-4 rounded-xl border border-border bg-card/60 p-5" aria-label="Concept details">
          {selected ? (
            <>
              <div>
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">
                  {selected.kind}
                </span>
                <h2 className="mt-2 text-lg font-semibold leading-6 tracking-tight">{selected.title}</h2>
                <p className="mt-2 text-xs leading-5 text-muted-foreground">{selected.description}</p>
                {moduleTitle ? (
                  <p className="mt-3 text-[11px] text-muted-foreground">
                    Module <span className="text-foreground">{moduleTitle}</span>
                  </p>
                ) : null}
              </div>

              <div className="rounded-lg border border-border bg-black/20 p-3">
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

              <div>
                <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                  Prerequisites
                </h3>
                <div className="mt-2 space-y-1">
                  {[...prerequisiteIds].length === 0 ? (
                    <p className="text-[11px] text-muted-foreground">No direct prerequisites.</p>
                  ) : (
                    [...prerequisiteIds].map((id) => {
                      const node = index.byId.get(id);
                      if (!node) return null;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => selectConcept(id)}
                          className={relationButtonClass(id === selectedId)}
                          aria-label={`Focus prerequisite ${node.title}`}
                        >
                          {node.title}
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
                  {[...dependentIds].length === 0 ? (
                    <p className="text-[11px] text-muted-foreground">Nothing depends on this yet.</p>
                  ) : (
                    [...dependentIds].map((id) => {
                      const node = index.byId.get(id);
                      if (!node) return null;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => selectConcept(id)}
                          className={relationButtonClass(id === selectedId)}
                          aria-label={`Focus dependent concept ${node.title}`}
                        >
                          {node.title}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <Link
                href={`/learn/${encodeURIComponent(graph.id)}/${encodeURIComponent(selected.id)}`}
                className={buttonVariants({ className: "w-full" })}
              >
                Open learning page <ArrowUpRight className="size-3.5" />
              </Link>
            </>
          ) : (
            <p className="rounded-lg border border-dashed border-border bg-black/10 p-4 text-xs leading-5 text-muted-foreground">
              Select a concept in the map or the index to inspect its prerequisites, dependents, and
              syllabus provenance.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
