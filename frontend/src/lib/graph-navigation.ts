import { MarkerType, type Edge, type Node } from "@xyflow/react";

import type { ConceptKind, GraphOut, NodeOut } from "./api";

export type ConceptData = {
  title: string;
  kind: ConceptKind;
  description: string;
  confidence: number;
  origin: string;
  page: number | null;
  moduleTitle: string;
  prerequisiteCount: number;
  dependentCount: number;
  role: "selected" | "prerequisite" | "dependent" | "dimmed" | "default";
  explore: boolean;
};

export type ConceptFlowNode = Node<ConceptData, "concept">;

type RelationData = {
  relation: "hierarchy" | "prerequisite";
  sourceId: string;
  status: string;
  muted: boolean;
  emphasized: boolean;
};

type RelationFlowEdge = Edge<RelationData, "smoothstep">;

export type GraphIndex = {
  byId: Map<string, NodeOut>;
  moduleIds: Map<string, string>;
  depths: Map<string, number>;
  prerequisiteCounts: Map<string, number>;
  dependentCounts: Map<string, number>;
  orderedNodes: NodeOut[];
};

export type LayoutOptions = {
  selectedNodeId?: string | null;
  prerequisiteIds?: ReadonlySet<string>;
  dependentIds?: ReadonlySet<string>;
  dimmedNodeIds?: ReadonlySet<string>;
  visibleNodeIds?: ReadonlySet<string>;
  explore?: boolean;
};

export function buildGraphIndex(graph: GraphOut): GraphIndex {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const moduleIds = new Map<string, string>();
  const depths = new Map<string, number>();
  const prerequisiteCounts = new Map<string, number>();
  const dependentCounts = new Map<string, number>();

  for (const node of graph.nodes) {
    let cursor = node;
    const seen = new Set<string>();
    while (!seen.has(cursor.id)) {
      seen.add(cursor.id);
      const parent = cursor.parent_id ? byId.get(cursor.parent_id) : undefined;
      if (!parent) break;
      cursor = parent;
    }
    moduleIds.set(node.id, cursor.id);

    let depth = 0;
    let ancestor = node.parent_id ? byId.get(node.parent_id) : undefined;
    const depthSeen = new Set<string>([node.id]);
    while (ancestor && !depthSeen.has(ancestor.id)) {
      depthSeen.add(ancestor.id);
      depth += 1;
      ancestor = ancestor.parent_id ? byId.get(ancestor.parent_id) : undefined;
    }
    depths.set(node.id, depth);
  }

  for (const edge of graph.edges) {
    if (edge.status === "rejected") continue;
    dependentCounts.set(
      edge.prerequisite_node_id,
      (dependentCounts.get(edge.prerequisite_node_id) ?? 0) + 1,
    );
    prerequisiteCounts.set(
      edge.dependent_node_id,
      (prerequisiteCounts.get(edge.dependent_node_id) ?? 0) + 1,
    );
  }

  return {
    byId,
    moduleIds,
    depths,
    prerequisiteCounts,
    dependentCounts,
    orderedNodes: [...graph.nodes].sort(
      (left, right) =>
        (depths.get(left.id) ?? 0) - (depths.get(right.id) ?? 0) ||
        left.order_index - right.order_index ||
        left.title.localeCompare(right.title) ||
        left.id.localeCompare(right.id),
    ),
  };
}

export function searchNodes(
  graph: GraphOut,
  query: string,
  moduleId: string | null = null,
): NodeOut[] {
  const index = buildGraphIndex(graph);
  const needle = query.trim().toLocaleLowerCase();
  return index.orderedNodes.filter((node) => {
    if (moduleId && index.moduleIds.get(node.id) !== moduleId) return false;
    if (!needle) return true;
    return (
      node.title.toLocaleLowerCase().includes(needle) ||
      node.description.toLocaleLowerCase().includes(needle)
    );
  });
}

export function relatedIds(graph: GraphOut, selectedId: string | null) {
  const prerequisiteIds = new Set<string>();
  const dependentIds = new Set<string>();
  if (selectedId) {
    for (const edge of graph.edges) {
      if (edge.status === "rejected") continue;
      if (edge.dependent_node_id === selectedId) prerequisiteIds.add(edge.prerequisite_node_id);
      if (edge.prerequisite_node_id === selectedId) dependentIds.add(edge.dependent_node_id);
    }
  }
  return {
    prerequisiteIds,
    dependentIds,
    relatedIds: new Set([...prerequisiteIds, ...dependentIds]),
  };
}

export function layoutGraph(graph: GraphOut, options: LayoutOptions = {}) {
  const index = buildGraphIndex(graph);
  const selected = options.selectedNodeId ?? null;
  const prerequisites = options.prerequisiteIds ?? new Set<string>();
  const dependents = options.dependentIds ?? new Set<string>();
  const dimmed = options.dimmedNodeIds ?? new Set<string>();
  const visible = options.visibleNodeIds;
  const rows = new Map<number, NodeOut[]>();

  for (const node of graph.nodes) {
    const depth = index.depths.get(node.id) ?? 0;
    rows.set(depth, [...(rows.get(depth) ?? []), node]);
  }

  const nodes: ConceptFlowNode[] = [...rows.entries()]
    .sort(([left], [right]) => left - right)
    .flatMap(([depth, row]) =>
      [...row]
        .sort(
          (left, right) =>
            left.order_index - right.order_index ||
            left.title.localeCompare(right.title) ||
            left.id.localeCompare(right.id),
        )
        .filter((node) => !visible || visible.has(node.id))
        .map((node) => {
          const moduleId = index.moduleIds.get(node.id);
          const moduleTitle = moduleId ? index.byId.get(moduleId)?.title ?? "" : "";
          const role: ConceptData["role"] =
            node.id === selected
              ? "selected"
              : prerequisites.has(node.id)
                ? "prerequisite"
                : dependents.has(node.id)
                  ? "dependent"
                  : dimmed.has(node.id)
                    ? "dimmed"
                    : "default";
          return {
            id: node.id,
            type: "concept" as const,
            position: { x: 40 + depth * 300, y: 40 + row.indexOf(node) * 140 },
            data: {
              title: node.title,
              kind: node.kind,
              description: node.description,
              confidence: node.confidence,
              origin: node.origin,
              page: node.source_span?.page_number ?? null,
              moduleTitle,
              prerequisiteCount: index.prerequisiteCounts.get(node.id) ?? 0,
              dependentCount: index.dependentCounts.get(node.id) ?? 0,
              role,
              explore: options.explore ?? false,
            },
            selected: node.id === selected,
            draggable: false,
          };
        }),
    );

  const edges: RelationFlowEdge[] = [];
  const isVisible = (id: string) => !visible || visible.has(id);
  const edgeMuted = (source: string, target: string) =>
    dimmed.has(source) || dimmed.has(target);
  const edgeEmphasized = (source: string, target: string) =>
    source === selected || target === selected || prerequisites.has(source) || dependents.has(target);

  for (const node of graph.nodes) {
    if (!node.parent_id || !index.byId.has(node.parent_id)) continue;
    if (!isVisible(node.id) || !isVisible(node.parent_id)) continue;
    const muted = edgeMuted(node.parent_id, node.id);
    edges.push({
      id: `hierarchy-${node.parent_id}-${node.id}`,
      source: node.parent_id,
      target: node.id,
      type: "smoothstep",
      data: {
        relation: "hierarchy",
        sourceId: node.id,
        status: "",
        muted,
        emphasized: edgeEmphasized(node.parent_id, node.id),
      },
      label: options.explore ? "contains" : undefined,
      labelStyle: { fill: "#4b9e80", fontSize: 9, fontFamily: "monospace" },
      labelBgStyle: { fill: "#07100e", fillOpacity: 0.85 },
      style: { stroke: "#4b9e80", strokeWidth: 1.4, opacity: muted ? 0.18 : 0.9 },
      markerEnd: { type: MarkerType.ArrowClosed, color: "#4b9e80" },
    });
  }

  for (const edge of graph.edges) {
    if (edge.status === "rejected") continue;
    if (!index.byId.has(edge.prerequisite_node_id) || !index.byId.has(edge.dependent_node_id)) {
      continue;
    }
    if (!isVisible(edge.prerequisite_node_id) || !isVisible(edge.dependent_node_id)) continue;
    const proposed = edge.status === "proposed";
    const color = proposed ? "#f0c674" : "#7cf5c4";
    const muted = edgeMuted(edge.prerequisite_node_id, edge.dependent_node_id);
    edges.push({
      id: `prerequisite-${edge.id}`,
      source: edge.prerequisite_node_id,
      target: edge.dependent_node_id,
      type: "smoothstep",
      data: {
        relation: "prerequisite",
        sourceId: edge.id,
        status: edge.status,
        muted,
        emphasized: edgeEmphasized(edge.prerequisite_node_id, edge.dependent_node_id),
      },
      label: options.explore ? "requires" : proposed ? "proposed" : "accepted",
      labelStyle: { fill: color, fontSize: 9, fontFamily: "monospace" },
      labelBgStyle: { fill: "#07100e", fillOpacity: 0.85 },
      style: {
        stroke: color,
        strokeWidth: edgeEmphasized(edge.prerequisite_node_id, edge.dependent_node_id) ? 2.6 : 1.6,
        strokeDasharray: "6 4",
        opacity: muted ? 0.18 : 0.95,
      },
      markerEnd: { type: MarkerType.ArrowClosed, color },
    });
  }

  return { nodes, edges, index };
}
