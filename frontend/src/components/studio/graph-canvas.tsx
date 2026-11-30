"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type NodeProps,
} from "@xyflow/react";
import { ChevronDown, ChevronRight } from "lucide-react";
import "@xyflow/react/dist/style.css";

import { CompletionToggle, completedNodeClass } from "@/components/graph-completion";
import {
  layoutGraph,
  type ConceptData,
  type ConceptFlowNode,
} from "@/lib/graph-navigation";
import type { GraphOut } from "@/lib/api";
import { cn } from "@/lib/utils";

const kindLabels: Record<ConceptData["kind"], string> = {
  unit: "Unit",
  topic: "Topic",
  subtopic: "Subtopic",
  concept: "Concept",
};

const cardStyles: Record<ConceptData["kind"], string> = {
  unit: "border-emerald-200 bg-emerald-50/70",
  topic: "border-[#d7e4dc] bg-white",
  subtopic: "border-[#dfe8e2] bg-white",
  concept: "border-[#dbe4dd] bg-white",
};

const accentStyles: Record<ConceptData["kind"], string> = {
  unit: "bg-emerald-500",
  topic: "bg-emerald-400",
  subtopic: "bg-emerald-300",
  concept: "bg-amber-400",
};

const roleStyles: Record<ConceptData["role"], string> = {
  selected:
    "border-primary ring-2 ring-primary/20 shadow-[0_10px_26px_rgba(15,122,90,0.14)]",
  prerequisite: "border-sky-300",
  dependent: "border-violet-300",
  dimmed: "opacity-30",
  default: "",
};

function ConceptCard({ id, data }: NodeProps<ConceptFlowNode>) {
  const grouped = data.kind !== "concept";
  return (
    <div
      aria-label={`${kindLabels[data.kind]} ${data.title}${
        data.group?.collapsed ? ", collapsed" : ""
      }${data.group?.collapsed ? `, ${data.group.hiddenCount} hidden` : ""}${
        data.role === "selected" ? ", selected" : ""
      }${data.completed ? ", done" : ""}`}
      className={cn(
        "group relative flex h-full w-full flex-col justify-center overflow-hidden rounded-xl border px-3.5 py-2 text-left shadow-[0_1px_2px_rgba(20,32,27,0.04)] transition-all duration-200",
        cardStyles[data.kind],
        roleStyles[data.role],
        data.completed ? completedNodeClass : "",
      )}
    >
      <Handle
        id="top"
        type="target"
        position={Position.Top}
        isConnectable={false}
        className="!size-1.5 !border-none !bg-primary"
      />
      <span
        aria-hidden
        className={cn(
          "absolute inset-y-3 left-0 w-0.5 rounded-r-full",
          accentStyles[data.kind],
        )}
      />
      <div className="flex min-h-5 items-center gap-1.5 pl-1.5">
        <span className="text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          {kindLabels[data.kind]}
        </span>
        {data.group?.collapsed && data.group.hiddenCount > 0 ? (
          <span className="rounded-full bg-muted px-1.5 py-px text-[9px] font-medium text-muted-foreground">
            {data.group.hiddenCount} hidden
          </span>
        ) : null}
        {grouped && data.group && data.onToggleGroup ? (
          <button
            type="button"
            aria-label={`${data.group.collapsed ? "Expand" : "Collapse"} ${data.title}`}
            onClick={(event) => {
              event.stopPropagation();
              data.onToggleGroup?.(id);
            }}
            className="ml-auto grid size-5 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            {data.group.collapsed ? (
              <ChevronRight className="size-3.5" aria-hidden />
            ) : (
              <ChevronDown className="size-3.5" aria-hidden />
            )}
          </button>
        ) : data.onToggleComplete ? (
          <span className="ml-auto">
            <CompletionToggle
              title={data.title}
              completed={data.completed}
              onToggle={() => data.onToggleComplete?.(id)}
              compact
            />
          </span>
        ) : null}
      </div>
      <p className="mt-0.5 line-clamp-2 pl-1.5 text-[15px] font-semibold leading-5 text-foreground">
        {data.title}
      </p>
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
const VIEWPORT_PREFIX = "aceflow:viewport:";

type Props = {
  graph: GraphOut;
  selectedNodeId: string | null;
  onSelectNode: (id: string | null) => void;
  onSelectEdge?: (id: string) => void;
  explore?: boolean;
  prerequisiteIds?: ReadonlySet<string>;
  dependentIds?: ReadonlySet<string>;
  dimmedNodeIds?: ReadonlySet<string>;
  visibleNodeIds?: ReadonlySet<string>;
  collapsedGroupIds?: ReadonlySet<string>;
  onToggleGroup?: (id: string) => void;
  completedIds?: ReadonlySet<string>;
  onToggleComplete?: (id: string) => void;
  onPaneClick?: () => void;
  className?: string;
};

function readViewport(graphId: string) {
  try {
    const saved = window.sessionStorage.getItem(`${VIEWPORT_PREFIX}${graphId}`);
    if (!saved) return null;
    const parsed = JSON.parse(saved) as {
      x?: unknown;
      y?: unknown;
      zoom?: unknown;
      width?: unknown;
    };
    if (
      typeof parsed.x === "number" &&
      typeof parsed.y === "number" &&
      typeof parsed.zoom === "number"
    ) {
      // A map fitted on a wide window is not useful on a phone, so ignore a
      // saved viewport that was captured at a very different window width.
      if (typeof parsed.width === "number" && Math.abs(parsed.width - window.innerWidth) > 160) {
        return null;
      }
      return { x: parsed.x, y: parsed.y, zoom: parsed.zoom };
    }
  } catch {
    // Viewport persistence is optional.
  }
  return null;
}

function GraphCanvasInner({
  graph,
  selectedNodeId,
  onSelectNode,
  onSelectEdge,
  explore = false,
  prerequisiteIds,
  dependentIds,
  dimmedNodeIds,
  visibleNodeIds,
  collapsedGroupIds,
  onToggleGroup,
  completedIds,
  onToggleComplete,
  onPaneClick,
  className,
}: Props) {
  const flow = useReactFlow();
  const [ready, setReady] = useState(false);
  const [initialViewport] = useState(() => readViewport(graph.id));
  const lastWindowWidth = useRef(0);
  const prerequisiteScope = prerequisiteIds ?? EMPTY_IDS;
  const dependentScope = dependentIds ?? EMPTY_IDS;
  const dimmedScope = dimmedNodeIds ?? EMPTY_IDS;
  const visibleScope = visibleNodeIds;
  const collapsedScope = collapsedGroupIds ?? EMPTY_IDS;
  const completedScope = completedIds ?? EMPTY_IDS;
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
        completedIds: completedScope,
        onToggleComplete,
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
      completedScope,
      onToggleComplete,
      explore,
    ],
  );

  useEffect(() => {
    if (!ready || !selectedNodeId) return;
    const frame = requestAnimationFrame(() => {
      const rendered = flow.getNode(selectedNodeId);
      if (!rendered) return;
      const node = nodes.find((item) => item.id === selectedNodeId);
      const width = rendered.measured?.width ?? node?.data.layoutWidth ?? 260;
      const height = rendered.measured?.height ?? node?.data.layoutHeight ?? 76;
      void flow.setCenter(rendered.position.x + width / 2, rendered.position.y + height / 2, {
        zoom: 1.02,
        duration: 280,
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [ready, selectedNodeId, flow, nodes]);

  useEffect(() => {
    lastWindowWidth.current = window.innerWidth;
    let timer: number | undefined;
    const onResize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const width = window.innerWidth;
        if (Math.abs(width - lastWindowWidth.current) < 120) return;
        lastWindowWidth.current = width;
        void flow.fitView({ padding: "8%", maxZoom: 1, duration: 200 });
      }, 180);
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", onResize);
    };
  }, [flow]);

  const rememberViewport = useCallback(
    (_event: unknown, viewport: { x: number; y: number; zoom: number }) => {
      try {
        window.sessionStorage.setItem(
          `${VIEWPORT_PREFIX}${graph.id}`,
          JSON.stringify({ ...viewport, width: window.innerWidth }),
        );
      } catch {
        // Viewport persistence is optional.
      }
    },
    [graph.id],
  );

  return (
    <div className={cn("relative h-full w-full overflow-hidden bg-[#fbfcfa]", className)}>
      <div className="absolute right-4 top-4 z-10">
        <button
          type="button"
          onClick={() => void flow.fitView({ padding: "8%", maxZoom: 1, duration: 260 })}
          className="rounded-full border border-border bg-white/95 px-3 py-1.5 text-xs font-medium text-muted-foreground shadow-sm backdrop-blur transition-colors hover:border-primary/40 hover:text-foreground"
        >
          Fit to screen
        </button>
      </div>

      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable
        defaultViewport={initialViewport ?? undefined}
        fitView={!initialViewport}
        fitViewOptions={{ padding: "8%", maxZoom: 1 }}
        minZoom={0.04}
        maxZoom={1.6}
        onInit={() => setReady(true)}
        onNodeClick={(_event, node) => {
          onSelectNode(node.id);
          const data = node.data as ConceptData;
          if (data.group?.collapsed && onToggleGroup) onToggleGroup(node.id);
        }}
        onPaneClick={onPaneClick}
        onMoveEnd={rememberViewport}
        onEdgeClick={(_event, edge) => {
          if (!explore && edge.data?.relation === "prerequisite" && onSelectEdge) {
            onSelectEdge(edge.data.sourceId);
          }
        }}
      >
        <Background gap={28} size={1} color="#e1e9e3" />
        <Controls showInteractive={false} />
      </ReactFlow>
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
