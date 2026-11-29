"use client";

import { useMemo } from "react";
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import type { ConceptKind, GraphOut, NodeOut } from "@/lib/api";
import { cn } from "@/lib/utils";

type ConceptData = {
  title: string;
  kind: ConceptKind;
  description: string;
  confidence: number;
  origin: string;
  page: number | null;
};

type ConceptFlowNode = Node<ConceptData, "concept">;

type RelationData = {
  relation: "hierarchy" | "prerequisite";
  sourceId: string;
  status: string;
};

type RelationFlowEdge = Edge<RelationData, "smoothstep">;

const kindStyles: Record<ConceptKind, string> = {
  unit: "border-emerald-300/60 bg-emerald-400/10 text-emerald-100",
  topic: "border-sky-300/50 bg-sky-400/10 text-sky-100",
  subtopic: "border-violet-300/50 bg-violet-400/10 text-violet-100",
  concept: "border-amber-300/50 bg-amber-400/10 text-amber-100",
};

function ConceptCard({ data, selected }: NodeProps<ConceptFlowNode>) {
  return (
    <div
      role="button"
      tabIndex={0}
      className={cn(
        "w-56 rounded-lg border px-3 py-2 text-left shadow-lg shadow-black/30 transition-colors",
        kindStyles[data.kind],
        selected ? "ring-2 ring-primary ring-offset-2 ring-offset-[#07100e]" : "",
      )}
    >
      <Handle type="target" position={Position.Left} isConnectable={false} className="!size-1.5 !border-none !bg-primary" />
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[9px] uppercase tracking-[0.14em] opacity-80">{data.kind}</span>
        <span className="font-mono text-[9px] opacity-80">{Math.round(data.confidence * 100)}%</span>
      </div>
      <p className="mt-1 line-clamp-2 text-xs font-medium leading-4">{data.title}</p>
      <p className="mt-1 font-mono text-[9px] opacity-70">
        {data.origin}
        {data.page != null ? ` · p${data.page}` : ""}
      </p>
      <Handle type="source" position={Position.Right} isConnectable={false} className="!size-1.5 !border-none !bg-primary" />
    </div>
  );
}

const nodeTypes = { concept: ConceptCard };

function nodeDepth(node: NodeOut, byId: Map<string, NodeOut>, cache: Map<string, number>): number {
  const cached = cache.get(node.id);
  if (cached !== undefined) return cached;
  let depth = 0;
  let cursor = node.parent_id;
  const seen = new Set<string>([node.id]);
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    depth += 1;
    const parent = byId.get(cursor);
    if (!parent) break;
    cache.set(parent.id, Math.max(cache.get(parent.id) ?? 0, depth - 1));
    cursor = parent.parent_id;
  }
  cache.set(node.id, depth);
  return depth;
}

function layout(graph: GraphOut, selectedNodeId: string | null, selectedEdgeId: string | null) {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const depths = new Map<string, number>();
  const rows = new Map<number, NodeOut[]>();

  for (const node of graph.nodes) {
    const depth = nodeDepth(node, byId, depths);
    rows.set(depth, [...(rows.get(depth) ?? []), node]);
  }

  const nodes: ConceptFlowNode[] = [...rows.entries()]
    .sort(([left], [right]) => left - right)
    .flatMap(([depth, row]) =>
      [...row]
        .sort((left, right) => left.order_index - right.order_index || left.title.localeCompare(right.title))
        .map((node, index) => ({
          id: node.id,
          type: "concept" as const,
          position: { x: 40 + depth * 300, y: 40 + index * 140 },
          data: {
            title: node.title,
            kind: node.kind,
            description: node.description,
            confidence: node.confidence,
            origin: node.origin,
            page: node.source_span?.page_number ?? null,
          },
          selected: node.id === selectedNodeId,
          draggable: false,
        })),
    );

  const edges: RelationFlowEdge[] = [];

  for (const node of graph.nodes) {
    if (!node.parent_id || !byId.has(node.parent_id)) continue;
    edges.push({
      id: `hierarchy-${node.parent_id}-${node.id}`,
      source: node.parent_id,
      target: node.id,
      type: "smoothstep",
      data: { relation: "hierarchy", sourceId: node.id, status: "" },
      style: { stroke: "#4b9e80", strokeWidth: 1.4 },
      markerEnd: { type: MarkerType.ArrowClosed, color: "#4b9e80" },
    });
  }

  for (const edge of graph.edges) {
    if (edge.status === "rejected" || !byId.has(edge.prerequisite_node_id) || !byId.has(edge.dependent_node_id)) continue;
    const proposed = edge.status === "proposed";
    const color = proposed ? "#f0c674" : "#7cf5c4";
    edges.push({
      id: `prerequisite-${edge.id}`,
      source: edge.prerequisite_node_id,
      target: edge.dependent_node_id,
      type: "smoothstep",
      data: { relation: "prerequisite", sourceId: edge.id, status: edge.status },
      label: proposed ? "proposed" : "accepted",
      labelStyle: { fill: color, fontSize: 9, fontFamily: "monospace" },
      labelBgStyle: { fill: "#07100e", fillOpacity: 0.85 },
      style: { stroke: color, strokeWidth: proposed ? 1.8 : 1.5, strokeDasharray: "6 4" },
      markerEnd: { type: MarkerType.ArrowClosed, color },
      selected: edge.id === selectedEdgeId,
    });
  }

  return { nodes, edges };
}

type Props = {
  graph: GraphOut;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  onSelectNode: (id: string) => void;
  onSelectEdge: (id: string) => void;
};

export function GraphCanvas({ graph, selectedNodeId, selectedEdgeId, onSelectNode, onSelectEdge }: Props) {
  const { nodes, edges } = useMemo(
    () => layout(graph, selectedNodeId, selectedEdgeId),
    [graph, selectedNodeId, selectedEdgeId],
  );

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-[#08120f]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            graph canvas · deterministic layout
          </p>
          <p className="mt-1 text-xs text-accent">
            Model output is a proposal requiring review — solid green lines show hierarchy; dashed
            lines show prerequisites.
          </p>
        </div>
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
          minZoom={0.2}
          maxZoom={1.6}
          onNodeClick={(_event, node) => onSelectNode(node.id)}
          onEdgeClick={(_event, edge) => {
            if (edge.data?.relation === "prerequisite") onSelectEdge(edge.data.sourceId);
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
        {graph.nodes.length} concepts · {graph.edges.length} prerequisites · version {graph.version.version_number}{" "}
        <span className="font-mono uppercase">{graph.version.status}</span>
      </div>
    </div>
  );
}
