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
  group?: {
    collapsed: boolean;
    childCount: number;
    hiddenCount: number;
  };
  onToggleGroup?: (id: string) => void;
  layoutWidth?: number;
  layoutHeight?: number;
};

export type ConceptFlowNode = Node<ConceptData, "concept">;

export type RelationData = {
  relation: "hierarchy" | "prerequisite";
  sourceId: string;
  targetId: string;
  status: string;
  muted: boolean;
  emphasized: boolean;
};

export type RelationFlowEdge = Edge<RelationData, "smoothstep">;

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
  collapsedGroupIds?: ReadonlySet<string>;
  onToggleGroup?: (id: string) => void;
  explore?: boolean;
};

const SLOT_WIDTH = 280;
const ROW_HEIGHT = 158;
const NODE_WIDTH = 224;
const NODE_HEIGHT = 78;
const GROUP_HEADER_HEIGHT = 64;
const GROUP_INSET = 12;

export const GRAPH_COLORS = {
  hierarchy: "#2f8f6c",
  proposed: "#a8641c",
  accepted: "#1f7a5c",
  labelBackground: "#ffffff",
} as const;

function compareNodes(left: NodeOut, right: NodeOut): number {
  return (
    left.order_index - right.order_index ||
    left.title.localeCompare(right.title) ||
    left.id.localeCompare(right.id)
  );
}

function isGroup(node: NodeOut): boolean {
  return node.kind !== "concept";
}

function buildParentChains(byId: Map<string, NodeOut>): Map<string, NodeOut[]> {
  const chains = new Map<string, NodeOut[]>();
  for (const node of byId.values()) {
    const chain: NodeOut[] = [];
    const seen = new Set<string>([node.id]);
    let cursor = node.parent_id ? byId.get(node.parent_id) : undefined;
    while (cursor && !seen.has(cursor.id)) {
      chain.push(cursor);
      seen.add(cursor.id);
      cursor = cursor.parent_id ? byId.get(cursor.parent_id) : undefined;
    }
    chains.set(node.id, chain);
  }
  return chains;
}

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
        compareNodes(left, right),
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

/** Longest-path ranks over hierarchy and prerequisite edges, top to bottom. */
export function rankNodes(graph: GraphOut): Map<string, number> {
  const index = buildGraphIndex(graph);
  const ordered = [...graph.nodes].sort(compareNodes);
  const ranks = new Map(ordered.map((node) => [node.id, index.depths.get(node.id) ?? 0]));
  const indegree = new Map(ordered.map((node) => [node.id, 0]));
  const outgoing = new Map<string, string[]>(ordered.map((node) => [node.id, []]));

  function addEdge(source: string, target: string) {
    if (!outgoing.has(source) || !indegree.has(target)) return;
    outgoing.get(source)!.push(target);
    indegree.set(target, (indegree.get(target) ?? 0) + 1);
  }

  for (const node of graph.nodes) {
    if (node.parent_id && index.byId.has(node.parent_id)) {
      addEdge(node.parent_id, node.id);
    }
  }
  for (const edge of graph.edges) {
    if (edge.status === "rejected") continue;
    addEdge(edge.prerequisite_node_id, edge.dependent_node_id);
  }

  const queue = ordered.filter((node) => (indegree.get(node.id) ?? 0) === 0).map((node) => node.id);
  while (queue.length > 0) {
    queue.sort((left, right) => {
      const leftNode = index.byId.get(left);
      const rightNode = index.byId.get(right);
      return leftNode && rightNode ? compareNodes(leftNode, rightNode) : left.localeCompare(right);
    });
    const current = queue.shift()!;
    const currentRank = ranks.get(current) ?? 0;
    for (const target of outgoing.get(current) ?? []) {
      ranks.set(target, Math.max(ranks.get(target) ?? 0, currentRank + 1));
      const remaining = (indegree.get(target) ?? 0) - 1;
      indegree.set(target, remaining);
      if (remaining === 0) queue.push(target);
    }
  }

  return ranks;
}

type Span = { start: number; end: number };

export function layoutGraph(graph: GraphOut, options: LayoutOptions = {}) {
  const index = buildGraphIndex(graph);
  const ranks = rankNodes(graph);
  const collapsed = options.collapsedGroupIds ?? new Set<string>();
  const parentChains = buildParentChains(index.byId);
  const hidden = new Set<string>();

  for (const node of graph.nodes) {
    if (parentChains.get(node.id)?.some((ancestor) => collapsed.has(ancestor.id))) {
      hidden.add(node.id);
    }
  }

  const allowedByFilter = (id: string) => !options.visibleNodeIds || options.visibleNodeIds.has(id);
  const layoutNodes = graph.nodes.filter((node) => !hidden.has(node.id) && allowedByFilter(node.id));
  const layoutIds = new Set(layoutNodes.map((node) => node.id));

  const children = new Map<string, NodeOut[]>();
  for (const node of layoutNodes) {
    if (node.parent_id && layoutIds.has(node.parent_id)) {
      children.set(node.parent_id, [...(children.get(node.parent_id) ?? []), node]);
    }
  }
  for (const list of children.values()) list.sort(compareNodes);

  const childIds = new Set([...children.values()].flat().map((node) => node.id));
  const roots = layoutNodes
    .filter((node) => !childIds.has(node.id))
    .sort(compareNodes);

  const spans = new Map<string, Span>();
  let nextSlot = 0;
  function place(node: NodeOut): Span {
    const existing = spans.get(node.id);
    if (existing) return existing;
    const descendants = children.get(node.id) ?? [];
    const span: Span =
      descendants.length === 0
        ? { start: nextSlot++, end: nextSlot }
        : (() => {
            const childSpans = descendants.map((child) => place(child));
            return {
              start: Math.min(...childSpans.map((item) => item.start)),
              end: Math.max(...childSpans.map((item) => item.end)),
            };
          })();
    spans.set(node.id, span);
    return span;
  }
  for (const root of roots) place(root);
  for (const node of layoutNodes) place(node);

  const maxRankBelowCache = new Map<string, number>();
  function maxRankBelow(id: string, seen: Set<string>): number {
    const cached = maxRankBelowCache.get(id);
    if (cached != null) return cached;
    let value = ranks.get(id) ?? 0;
    if (!seen.has(id)) {
      const nextSeen = new Set(seen).add(id);
      for (const child of children.get(id) ?? []) {
        value = Math.max(value, maxRankBelow(child.id, nextSeen));
      }
    }
    maxRankBelowCache.set(id, value);
    return value;
  }

  function descendantCount(id: string): number {
    let count = 0;
    const seen = new Set<string>([id]);
    const stack = [id];
    while (stack.length > 0) {
      const current = stack.pop()!;
      for (const node of graph.nodes) {
        if (node.parent_id !== current || seen.has(node.id)) continue;
        seen.add(node.id);
        count += 1;
        stack.push(node.id);
      }
    }
    return count;
  }

  const selected = options.selectedNodeId ?? null;
  const prerequisites = options.prerequisiteIds ?? new Set<string>();
  const dependents = options.dependentIds ?? new Set<string>();
  const dimmed = options.dimmedNodeIds ?? new Set<string>();

  const nodeRecords = layoutNodes.map((node) => {
    const rank = ranks.get(node.id) ?? 0;
    const span = spans.get(node.id) ?? { start: 0, end: nextSlot };
    const grouped = isGroup(node);
    const width = grouped
      ? Math.max(NODE_WIDTH, (span.end - span.start) * SLOT_WIDTH - GROUP_INSET * 2)
      : NODE_WIDTH;
    const height = grouped
      ? collapsed.has(node.id)
        ? GROUP_HEADER_HEIGHT
        : Math.max(GROUP_HEADER_HEIGHT, (maxRankBelow(node.id, new Set()) - rank + 1) * ROW_HEIGHT - 48)
      : NODE_HEIGHT;
    const x = grouped
      ? span.start * SLOT_WIDTH + GROUP_INSET
      : span.start * SLOT_WIDTH + (SLOT_WIDTH - NODE_WIDTH) / 2;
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
      position: { x, y: 32 + rank * ROW_HEIGHT },
      style: { width, height },
      zIndex: grouped ? 1 : 4,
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
        group: grouped
          ? {
              collapsed: collapsed.has(node.id),
              childCount: (children.get(node.id) ?? []).length,
              hiddenCount: collapsed.has(node.id) ? descendantCount(node.id) : 0,
            }
          : undefined,
        onToggleGroup: options.onToggleGroup,
        layoutWidth: width,
        layoutHeight: height,
      },
      selected: node.id === selected,
      draggable: false,
    } satisfies ConceptFlowNode;
  });

  nodeRecords.sort(
    (left, right) =>
      left.position.y - right.position.y ||
      left.position.x - right.position.x ||
      left.data.title.localeCompare(right.data.title),
  );
  const nodes: ConceptFlowNode[] = nodeRecords;

  function endpoint(id: string): string | null {
    if (!allowedByFilter(id)) return null;
    if (!hidden.has(id)) return layoutIds.has(id) ? id : null;
    for (const ancestor of parentChains.get(id) ?? []) {
      if (collapsed.has(ancestor.id) && !hidden.has(ancestor.id) && allowedByFilter(ancestor.id)) {
        return ancestor.id;
      }
    }
    return null;
  }

  const edgeMuted = (source: string, target: string) => dimmed.has(source) || dimmed.has(target);
  const edgeEmphasized = (source: string, target: string) =>
    source === selected ||
    target === selected ||
    prerequisites.has(source) ||
    dependents.has(target) ||
    prerequisites.has(target) ||
    dependents.has(source);

  const edges: RelationFlowEdge[] = [];

  for (const node of graph.nodes) {
    if (!node.parent_id || !index.byId.has(node.parent_id)) continue;
    const source = endpoint(node.parent_id);
    const target = endpoint(node.id);
    if (!source || !target || source === target) continue;
    const muted = edgeMuted(source, target) || edgeMuted(node.parent_id, node.id);
    edges.push({
      id:
        source === node.parent_id && target === node.id
          ? `hierarchy-${node.parent_id}-${node.id}`
          : `hierarchy-${node.id}-${source}-${target}`,
      source,
      target,
      sourceHandle: "bottom",
      targetHandle: "top",
      type: "smoothstep",
      data: {
        relation: "hierarchy",
        sourceId: node.id,
        targetId: target,
        status: "",
        muted,
        emphasized: edgeEmphasized(source, target),
      },
      label: options.explore ? "contains" : undefined,
      labelStyle: { fill: GRAPH_COLORS.hierarchy, fontSize: 9, fontFamily: "monospace" },
      labelBgStyle: { fill: GRAPH_COLORS.labelBackground, fillOpacity: 0.9 },
      style: {
        stroke: GRAPH_COLORS.hierarchy,
        strokeWidth: 1.4,
        opacity: muted ? 0.18 : 0.9,
      },
      markerEnd: { type: MarkerType.ArrowClosed, color: GRAPH_COLORS.hierarchy },
    });
  }

  for (const edge of graph.edges) {
    if (edge.status === "rejected") continue;
    const source = endpoint(edge.prerequisite_node_id);
    const target = endpoint(edge.dependent_node_id);
    if (!source || !target || source === target) continue;
    const proposed = edge.status === "proposed";
    const color = proposed ? GRAPH_COLORS.proposed : GRAPH_COLORS.accepted;
    const muted =
      edgeMuted(source, target) ||
      edgeMuted(edge.prerequisite_node_id, edge.dependent_node_id);
    edges.push({
      id: `prerequisite-${edge.id}`,
      source,
      target,
      sourceHandle: "bottom",
      targetHandle: "top",
      type: "smoothstep",
      data: {
        relation: "prerequisite",
        sourceId: edge.id,
        targetId: target,
        status: edge.status,
        muted,
        emphasized: edgeEmphasized(source, target),
      },
      label: options.explore ? "requires" : proposed ? "proposed" : "accepted",
      labelStyle: { fill: color, fontSize: 9, fontFamily: "monospace" },
      labelBgStyle: { fill: GRAPH_COLORS.labelBackground, fillOpacity: 0.9 },
      style: {
        stroke: color,
        strokeWidth: edgeEmphasized(source, target) ? 2.6 : 1.6,
        strokeDasharray: "6 4",
        opacity: muted ? 0.18 : 0.95,
      },
      markerEnd: { type: MarkerType.ArrowClosed, color },
    });
  }

  return { nodes, edges, index };
}
