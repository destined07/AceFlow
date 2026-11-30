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

import {
  GRAPH_COLORS,
  layoutGraph,
  type ConceptData,
  type ConceptFlowNode,
} from "@/lib/graph-navigation";
import type { GraphOut } from "@/lib/api";
import { cn } from "@/lib/utils";

const kindStyles: Record<ConceptData["kind"], string> = {
  unit: "border-primary/30 bg-primary/5 text-foreground",
  topic: "border-sky-600/25 bg-sky-50 text-sky-900",
  subtopic: "border-violet-600/25 bg-violet-50 text-violet-900",
  concept: "border-amber-600/25 bg-amber-50 text-amber-900",
};

const roleStyles: Record<ConceptData["role"], string> = {
  selected: "border-primary bg-primary/10 ring-2 ring-primary/30",
  prerequisite: "border-sky-500 bg-sky-50",
  dependent: "border-violet-500 bg-violet-50",
  dimmed: "opacity-30 saturate-50",
  default: "",
};

function ConceptCard({ id, data }: NodeProps<ConceptFlowNode>) {
  const grouped = data.kind !== "concept";

  if (grouped) {
    return (
      <div
        aria-label={`${data.title} group${data.group?.collapsed ? ", collapsed" : ""}`}
        className={cn(
          "pointer-events-none flex h-full w-full flex-col rounded-xl border border-dashed bg-card/60",
          kindStyles[data.kind],
          roleStyles[data.role],
        )}
      >
        <Handle
          id="top"
          type="target"
          position={Position.Top}
          isConnectable={false}
          className="!size-1.5 !border-none !bg-primary"
        />
        <div className="pointer-events-auto flex items-start justify-between gap-3 border-b border-border/70 px-3 py-2">
          <div className="min-w-0">
            <span className="font-mono text-[9px] uppercase tracking-[0.14em] opacity-70">
              {data.kind}
            </span>
            <p className="truncate text-xs font-semibold">{data.title}</p>
          </div>
          {data.onToggleGroup ? (
            <button
              type="button"
              aria-label={`${data.group?.collapsed ? "Expand" : "Collapse"} ${data.title}`}
              onClick={(event) => {
                event.stopPropagation();
                data.onToggleGroup?.(id);
              }}
              className="rounded-md border border-border bg-background px-2 py-1 font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground hover:border-primary/40 hover:text-foreground"
            >
              {data.group?.collapsed ? "Expand" : "Collapse"}
            </button>
          ) : null}
        </div>
        {data.group?.collapsed ? (
          <p className="px-3 py-2 font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">
            {data.group.hiddenCount} hidden · {data.group.childCount} direct
          </p>
        ) : null}
        <Handle
          id="bottom"
          type="source"
          position={Position.Bottom}
          isConnectable={false}
          className="!size-1.5 !border-none !bg-primary"
        />
      </div>
    );
  }

  return (
    <div
      aria-label={`${data.title}${data.role === "selected" ? ", selected" : ""}`}
      className={cn(
        "flex h-full w-full flex-col justify-center rounded-lg border bg-card px-3 py-2 transition-all duration-200",
        kindStyles[data.kind],
        roleStyles[data.role],
      )}
    >
      <Handle
        id="top"
        type="target"
        position={Position.Top}
        isConnectable={false}
        className="!size-1.5 !border-none !bg-primary"
      />
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-mono text-[9px] uppercase tracking-[0.14em] opacity-70">
          {data.kind}
        </span>
        <span className="shrink-0 font-mono text-[9px] opacity-70">
          {Math.round(data.confidence * 100)}%
        </span>
      </div>
      <p className="mt-1 line-clamp-2 text-xs font-medium leading-4">{data.title}</p>
      {data.explore ? (
        <>
          {data.description ? (
            <p className="mt-1 line-clamp-1 text-[10px] leading-4 opacity-70">{data.description}</p>
          ) : null}
          <div className="mt-1 flex items-center justify-between gap-2 font-mono text-[9px] opacity-65">
            <span className="truncate">{data.moduleTitle || "standalone"}</span>
            <span className="shrink-0">
              {data.prerequisiteCount > 0 ? `${data.prerequisiteCount} before` : ""}
              {data.dependentCount > 0 ? ` · ${data.dependentCount} after` : ""}
            </span>
          </div>
        </>
      ) : (
        <p className="mt-1 font-mono text-[9px] opacity-65">
          {data.origin}
          {data.page != null ? ` · p${data.page}` : ""}
        </p>
      )}
      <Handle
        id="bottom"
        type="source"
        position={Position.Bottom}
        isConnectable={false}
        className="!size-1.5 !border-none !bg-primary"
      />
    </div>
  );
}

const nodeTypes = { concept: ConceptCard };
const EMPTY_IDS: ReadonlySet<string> = new Set<string>();

type Props = {
  graph: GraphOut;
  selectedNodeId: string | null;
  selectedEdgeId?: string | null;
  onSelectNode: (id: string | null) => void;
  onSelectEdge?: (id: string) => void;
  explore?: boolean;
  prerequisiteIds?: ReadonlySet<string>;
  dependentIds?: ReadonlySet<string>;
  dimmedNodeIds?: ReadonlySet<string>;
  visibleNodeIds?: ReadonlySet<string>;
  collapsedGroupIds?: ReadonlySet<string>;
  onToggleGroup?: (id: string) => void;
  onPaneClick?: () => void;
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
  collapsedGroupIds,
  onToggleGroup,
  onPaneClick,
}: Props) {
  const flow = useReactFlow();
  const prerequisiteScope = prerequisiteIds ?? EMPTY_IDS;
  const dependentScope = dependentIds ?? EMPTY_IDS;
  const dimmedScope = dimmedNodeIds ?? EMPTY_IDS;
  const visibleScope = visibleNodeIds;
  const collapsedScope = collapsedGroupIds ?? EMPTY_IDS;
  const { nodes, edges } = useMemo(
    () =>
      layoutGraph(graph, {
        selectedNodeId,
        prerequisiteIds: prerequisiteScope,
        dependentIds: dependentScope,
        dimmedNodeIds: dimmedScope,
        visibleNodeIds: visibleScope,
        collapsedGroupIds: collapsedScope,
        onToggleGroup,
        explore,
      }),
    [
      graph,
      selectedNodeId,
      prerequisiteScope,
      dependentScope,
      dimmedScope,
      visibleScope,
      collapsedScope,
      onToggleGroup,
      explore,
    ],
  );

  const selectedEdge = graph.edges.find((edge) => edge.id === selectedEdgeId) ?? null;
  const selected = nodes.find((node) => node.id === selectedNodeId) ?? null;

  useEffect(() => {
    if (!explore) return;
    const frame = requestAnimationFrame(() => {
      void flow.fitView({ padding: 0.2, duration: 220 });
    });
    return () => cancelAnimationFrame(frame);
  }, [explore, flow, graph.id, visibleScope, collapsedScope]);

  function focusSelected() {
    if (!selected) return;
    const rendered = flow.getNode(selected.id);
    const width = rendered?.measured?.width ?? selected.data.layoutWidth ?? 224;
    const height = rendered?.measured?.height ?? selected.data.layoutHeight ?? 78;
    void flow.setCenter(selected.position.x + width / 2, selected.position.y + height / 2, {
      zoom: 1.2,
      duration: 260,
    });
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            graph canvas · {explore ? "interactive map" : "deterministic layout"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {explore
              ? "Top-down view. Drag to pan, scroll to zoom, collapse a group, or select a concept."
              : "Solid green lines show hierarchy; dashed lines show prerequisites from untrusted model output."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {explore ? (
            <>
              <button
                type="button"
                onClick={() => void flow.fitView({ padding: 0.2, duration: 260 })}
                className="rounded-md border border-border bg-background px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
              >
                Fit graph
              </button>
              <button
                type="button"
                onClick={() => void flow.setViewport({ x: 0, y: 0, zoom: 1 }, { duration: 260 })}
                className="rounded-md border border-border bg-background px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
              >
                Reset view
              </button>
              <button
                type="button"
                onClick={focusSelected}
                disabled={!selected}
                className="rounded-md border border-primary/30 bg-primary/5 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-primary transition-colors hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Focus concept
              </button>
            </>
          ) : null}
          <div className="flex flex-wrap gap-3 font-mono text-[10px] text-muted-foreground">
            <span className="flex items-center gap-1">
              <span
                className="h-0.5 w-4"
                style={{ backgroundColor: GRAPH_COLORS.hierarchy }}
              />{" "}
              contains
            </span>
            <span className="flex items-center gap-1">
              <span
                className="h-0.5 w-4 border-t border-dashed"
                style={{ borderColor: GRAPH_COLORS.proposed }}
              />{" "}
              proposed
            </span>
            <span className="flex items-center gap-1">
              <span
                className="h-0.5 w-4 border-t border-dashed"
                style={{ borderColor: GRAPH_COLORS.accepted }}
              />{" "}
              accepted
            </span>
          </div>
        </div>
      </div>

      <div className="h-[540px] w-full bg-background">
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
          onPaneClick={onPaneClick}
          onEdgeClick={(_event, edge) => {
            if (!explore && edge.data?.relation === "prerequisite" && onSelectEdge) {
              onSelectEdge(edge.data.sourceId);
            }
          }}
        >
          <Background gap={22} size={1} color="#dce5e0" />
          <Controls showInteractive={false} />
          <MiniMap
            pannable
            zoomable
            nodeColor={(node) => {
              const kind = (node.data as ConceptData).kind;
              return kind === "unit"
                ? GRAPH_COLORS.hierarchy
                : kind === "concept"
                  ? GRAPH_COLORS.proposed
                  : "#7ba3d8";
            }}
            maskColor="rgba(248, 250, 249, 0.75)"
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
