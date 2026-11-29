"use client";

import { useEffect, useMemo } from "react";
import {
  Background,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import { layoutGraph, type ConceptData, type ConceptFlowNode } from "@/lib/graph-navigation";
import type { GraphOut } from "@/lib/api";
import { cn } from "@/lib/utils";

const kindStyles: Record<ConceptData["kind"], string> = {
  unit: "border-emerald-300/60 bg-emerald-400/10 text-emerald-100",
  topic: "border-sky-300/50 bg-sky-400/10 text-sky-100",
  subtopic: "border-violet-300/50 bg-violet-400/10 text-violet-100",
  concept: "border-amber-300/50 bg-amber-400/10 text-amber-100",
};

const roleStyles: Record<ConceptData["role"], string> = {
  selected: "border-primary bg-primary/15 text-foreground ring-2 ring-primary ring-offset-2 ring-offset-[#07100e]",
  prerequisite: "border-sky-300/80 bg-sky-400/15 text-sky-50",
  dependent: "border-violet-300/80 bg-violet-400/15 text-violet-50",
  dimmed: "opacity-30 saturate-50",
  default: "",
};

function ConceptCard({ data }: NodeProps<ConceptFlowNode>) {
  return (
    <div
      aria-label={`${data.title}${data.role === "selected" ? ", selected" : ""}`}
      className={cn(
        "w-56 rounded-lg border px-3 py-2 text-left shadow-lg shadow-black/30 transition-all duration-200",
        kindStyles[data.kind],
        roleStyles[data.role],
      )}
    >
      <Handle
        type="target"
        position={Position.Left}
        isConnectable={false}
        className="!size-1.5 !border-none !bg-primary"
      />
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-mono text-[9px] uppercase tracking-[0.14em] opacity-80">
          {data.kind}
        </span>
        <span className="shrink-0 font-mono text-[9px] opacity-80">
          {Math.round(data.confidence * 100)}%
        </span>
      </div>
      <p className="mt-1 line-clamp-2 text-xs font-medium leading-4">{data.title}</p>
      {data.explore ? (
        <>
          {data.description ? (
            <p className="mt-1 line-clamp-1 text-[10px] leading-4 opacity-75">{data.description}</p>
          ) : null}
          <div className="mt-1 flex items-center justify-between gap-2 font-mono text-[9px] opacity-70">
            <span className="truncate">{data.moduleTitle || "standalone"}</span>
            <span className="shrink-0">
              {data.prerequisiteCount > 0 ? `before ${data.prerequisiteCount}` : ""}
              {data.dependentCount > 0 ? ` · after ${data.dependentCount}` : ""}
            </span>
          </div>
        </>
      ) : (
        <p className="mt-1 font-mono text-[9px] opacity-70">
          {data.origin}
          {data.page != null ? ` · p${data.page}` : ""}
        </p>
      )}
      <Handle
        type="source"
        position={Position.Right}
        isConnectable={false}
        className="!size-1.5 !border-none !bg-primary"
      />
    </div>
  );
}

const nodeTypes = { concept: ConceptCard };

type Props = {
  graph: GraphOut;
  selectedNodeId: string | null;
  selectedEdgeId?: string | null;
  onSelectNode: (id: string) => void;
  onSelectEdge?: (id: string) => void;
  explore?: boolean;
  prerequisiteIds?: ReadonlySet<string>;
  dependentIds?: ReadonlySet<string>;
  dimmedNodeIds?: ReadonlySet<string>;
  visibleNodeIds?: ReadonlySet<string>;
};

function GraphCanvasInner({
  graph,
  selectedNodeId,
  selectedEdgeId = null,
  onSelectNode,
  onSelectEdge,
  explore = false,
  prerequisiteIds,
  dependentIds,
  dimmedNodeIds,
  visibleNodeIds,
}: Props) {
  const flow = useReactFlow();
  const { nodes, edges } = useMemo(
    () =>
      layoutGraph(graph, {
        selectedNodeId,
        prerequisiteIds,
        dependentIds,
        dimmedNodeIds,
        visibleNodeIds,
        explore,
      }),
    [graph, selectedNodeId, prerequisiteIds, dependentIds, dimmedNodeIds, visibleNodeIds, explore],
  );

  const selectedEdge = graph.edges.find((edge) => edge.id === selectedEdgeId) ?? null;
  const selected = nodes.find((node) => node.id === selectedNodeId) ?? null;

  useEffect(() => {
    if (!explore) return;
    const frame = requestAnimationFrame(() => {
      void flow.fitView({ padding: 0.2, duration: 220 });
    });
    return () => cancelAnimationFrame(frame);
  }, [explore, flow, graph.id, visibleNodeIds]);

  function focusSelected() {
    if (!selected) return;
    void flow.setCenter(selected.position.x + 112, selected.position.y + 40, {
      zoom: 1.2,
      duration: 260,
    });
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-[#08120f]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            graph canvas · {explore ? "interactive map" : "deterministic layout"}
          </p>
          <p className="mt-1 text-xs text-accent">
            {explore
              ? "Drag to pan, scroll to zoom, or select a concept to see its relationships."
              : "Model output is a proposal requiring review — solid green lines show hierarchy; dashed lines show prerequisites."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {explore ? (
            <>
              <button
                type="button"
                onClick={() => void flow.fitView({ padding: 0.2, duration: 260 })}
                className="rounded-md border border-border bg-black/25 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
              >
                Fit graph
              </button>
              <button
                type="button"
                onClick={() => void flow.setViewport({ x: 0, y: 0, zoom: 1 }, { duration: 260 })}
                className="rounded-md border border-border bg-black/25 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
              >
                Reset view
              </button>
              <button
                type="button"
                onClick={focusSelected}
                disabled={!selected}
                className="rounded-md border border-primary/30 bg-primary/10 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-primary transition-colors hover:bg-primary/15 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Focus concept
              </button>
            </>
          ) : null}
          <div className="flex gap-3 font-mono text-[10px] text-muted-foreground">
            <span className="flex items-center gap-1">
              <span className="h-0.5 w-4 bg-[#4b9e80]" /> contains
            </span>
            <span className="flex items-center gap-1">
              <span className="h-0.5 w-4 border-t border-dashed border-[#f0c674]" /> proposed
            </span>
            <span className="flex items-center gap-1">
              <span className="h-0.5 w-4 border-t border-dashed border-[#7cf5c4]" /> accepted
            </span>
          </div>
        </div>
      </div>

      <div className="h-[540px] w-full">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable
          fitView
          fitViewOptions={{ padding: 0.2 }}
          minZoom={0.12}
          maxZoom={1.8}
          onNodeClick={(_event, node) => onSelectNode(node.id)}
          onEdgeClick={(_event, edge) => {
            if (!explore && edge.data?.relation === "prerequisite" && onSelectEdge) {
              onSelectEdge(edge.data.sourceId);
            }
          }}
        >
          <Background gap={22} size={1} color="#1c3029" />
          <Controls showInteractive={false} />
          <MiniMap
            pannable
            zoomable
            nodeColor={(node) => {
              const kind = (node.data as ConceptData).kind;
              return kind === "unit" ? "#7cf5c4" : kind === "concept" ? "#f0c674" : "#66a3ff";
            }}
            maskColor="rgba(7, 16, 14, 0.75)"
          />
        </ReactFlow>
      </div>

      <div className="border-t border-border px-4 py-2 text-[11px] text-muted-foreground">
        {nodes.length} of {graph.nodes.length} concepts · {edges.length} relationships · version{" "}
        {graph.version.version_number}{" "}
        <span className="font-mono uppercase">{graph.version.status}</span>
        {selectedEdge && !explore ? " · prerequisite selected" : ""}
      </div>
    </div>
  );
}

export function GraphCanvas(props: Props) {
  return (
    <ReactFlowProvider>
      <GraphCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
