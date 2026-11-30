import { MarkerType, type Edge, type Node } from "@xyflow/react";

import type { ConceptKind, EdgeOut, GraphOut, NodeOut, SourceSpan } from "./api";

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
  completed: boolean;
  group?: {
    collapsed: boolean;
    childCount: number;
    hiddenCount: number;
  };
  onToggleGroup?: (id: string) => void;
  onToggleComplete?: (id: string) => void;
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
  completedIds?: ReadonlySet<string>;
  onToggleComplete?: (id: string) => void;
  explore?: boolean;
};

export type ConceptRelation = {
  edge: EdgeOut;
  node: NodeOut;
};

export type ConceptContext = {
  node: NodeOut;
  parent: NodeOut | null;
  moduleNode: NodeOut | null;
  moduleTitle: string;
  breadcrumb: NodeOut[];
  subtopics: NodeOut[];
  prerequisites: ConceptRelation[];
  dependents: ConceptRelation[];
  previous: NodeOut | null;
  next: NodeOut | null;
  position: number;
  total: number;
  source: SourceSpan | null;
};

const SLOT_WIDTH = 316;
const ROW_HEIGHT = 150;
const NODE_WIDTH = 260;
const NODE_HEIGHT = 76;

export const GRAPH_COLORS = {
  hierarchy: "#cbd8d0",
  proposed: "#b7791f",
  accepted: "#0f7a5a",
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

/**
 * Derives the context a learner needs from an already-loaded graph. This works
 * for both drafts and published versions without adding a new API surface.
 */
export function conceptContext(graph: GraphOut, conceptId: string | null): ConceptContext | null {
  if (!conceptId) return null;
  const index = buildGraphIndex(graph);
  const node = index.byId.get(conceptId);
  if (!node) return null;

  const moduleId = index.moduleIds.get(node.id) ?? null;
  const moduleNode = moduleId ? index.byId.get(moduleId) ?? null : null;
  const moduleTitle = moduleNode?.title ?? "";

  const breadcrumb: NodeOut[] = [];
  const seen = new Set<string>([node.id]);
  let cursor = node.parent_id ? index.byId.get(node.parent_id) ?? null : null;
  while (cursor && !seen.has(cursor.id)) {
    breadcrumb.unshift(cursor);
    seen.add(cursor.id);
    cursor = cursor.parent_id ? index.byId.get(cursor.parent_id) ?? null : null;
  }

  const subtopics = graph.nodes
    .filter((child) => child.parent_id === node.id)
    .sort(compareNodes);

  const prerequisites: ConceptRelation[] = [];
  const dependents: ConceptRelation[] = [];
  for (const edge of graph.edges) {
    if (edge.status === "rejected") continue;
    if (edge.dependent_node_id === node.id) {
      const related = index.byId.get(edge.prerequisite_node_id);
      if (related) prerequisites.push({ edge, node: related });
    }
    if (edge.prerequisite_node_id === node.id) {
      const related = index.byId.get(edge.dependent_node_id);
      if (related) dependents.push({ edge, node: related });
    }
  }

  const journey = index.orderedNodes.filter(
    (candidate) => !moduleId || index.moduleIds.get(candidate.id) === moduleId,
  );
  const position = journey.findIndex((candidate) => candidate.id === node.id);
  const previous = position > 0 ? journey[position - 1] : null;
  const next = position >= 0 && position + 1 < journey.length ? journey[position + 1] : null;

  return {
    node,
    parent: node.parent_id ? index.byId.get(node.parent_id) ?? null : null,
    moduleNode,
    moduleTitle,
    breadcrumb,
    subtopics,
    prerequisites,
    dependents,
    previous,
    next,
    position: position >= 0 ? position + 1 : 0,
    total: journey.length,
    source: node.source_span,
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

  function rowSort(left: NodeOut, right: NodeOut): number {
    const leftModule = index.byId.get(index.moduleIds.get(left.id) ?? "");
    const rightModule = index.byId.get(index.moduleIds.get(right.id) ?? "");
    const leftParent = left.parent_id ? index.byId.get(left.parent_id) : undefined;
    const rightParent = right.parent_id ? index.byId.get(right.parent_id) : undefined;
    return (
      (leftModule?.order_index ?? 0) - (rightModule?.order_index ?? 0) ||
      (leftParent?.order_index ?? -1) - (rightParent?.order_index ?? -1) ||
      (leftParent?.title ?? "").localeCompare(rightParent?.title ?? "") ||
      compareNodes(left, right)
    );
  }

  const maxRank = Math.max(0, ...[...ranks.values()]);
  const rankBuckets: NodeOut[][] = Array.from({ length: maxRank + 1 }, () => []);
  for (const node of layoutNodes) {
    rankBuckets[ranks.get(node.id) ?? 0].push(node);
  }
  for (const bucket of rankBuckets) bucket.sort(rowSort);

  // One barycenter pass keeps each node near whatever it depends on. Every rank
  // is a fixed-width grid row, so visible cards cannot overlap, and edges always
  // travel from an earlier row to a later one.
  const xById = new Map<string, number>();
  for (let rank = 0; rank < rankBuckets.length; rank += 1) {
    const bucket = rankBuckets[rank];
    if (bucket.length === 0) continue;
    const centerOffset = (bucket.length - 1) / 2;
    const decorated = bucket.map((node, indexInRow) => {
      const neighbors: number[] = [];
      if (node.parent_id) {
        const parentX = xById.get(node.parent_id);
        if (parentX != null) neighbors.push(parentX);
      }
      for (const edge of graph.edges) {
        if (edge.status === "rejected" || edge.dependent_node_id !== node.id) continue;
        const sourceX = xById.get(edge.prerequisite_node_id);
        if (sourceX != null) neighbors.push(sourceX);
      }
      return {
        node,
        center:
          neighbors.length > 0
            ? neighbors.reduce((sum, value) => sum + value, 0) / neighbors.length
            : indexInRow - centerOffset,
      };
    });
    decorated.sort((left, right) => left.center - right.center || rowSort(left.node, right.node));
    decorated.forEach(({ node }, indexInRow) => {
      xById.set(node.id, indexInRow - centerOffset);
    });
  }

  const selected = options.selectedNodeId ?? null;
  const prerequisites = options.prerequisiteIds ?? new Set<string>();
  const dependents = options.dependentIds ?? new Set<string>();
  const dimmed = options.dimmedNodeIds ?? new Set<string>();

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

  const nodeRecords = layoutNodes.map((node) => {
    const rank = ranks.get(node.id) ?? 0;
    const grouped = isGroup(node);
    const directChildren = graph.nodes.filter((child) => child.parent_id === node.id).length;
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
      position: {
        x: (xById.get(node.id) ?? 0) * SLOT_WIDTH,
        y: rank * ROW_HEIGHT,
      },
      style: { width: NODE_WIDTH, height: NODE_HEIGHT },
      zIndex: node.id === selected ? 6 : 4,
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
        completed: options.completedIds?.has(node.id) ?? false,
        group: grouped
          ? {
              collapsed: collapsed.has(node.id),
              childCount: directChildren,
              hiddenCount: collapsed.has(node.id) ? descendantCount(node.id) : 0,
            }
          : undefined,
        onToggleGroup: options.onToggleGroup,
        onToggleComplete: options.onToggleComplete,
        layoutWidth: NODE_WIDTH,
        layoutHeight: NODE_HEIGHT,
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
      style: {
        stroke: GRAPH_COLORS.hierarchy,
        strokeWidth: 1.5,
        opacity: muted ? 0.16 : 0.95,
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
    const color =
      options.explore || !proposed ? GRAPH_COLORS.accepted : GRAPH_COLORS.proposed;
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
      style: {
        stroke: color,
        strokeWidth: edgeEmphasized(source, target) ? 2.6 : 1.7,
        strokeDasharray: "6 5",
        opacity: muted ? 0.16 : 0.95,
      },
      markerEnd: { type: MarkerType.ArrowClosed, color },
    });
  }

  return { nodes, edges, index };
}
