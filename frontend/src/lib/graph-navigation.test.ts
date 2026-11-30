import { describe, expect, it } from "vitest";

import type { EdgeOut, GraphOut, NodeOut } from "./api";
import {
  buildGraphIndex,
  layoutGraph,
  rankNodes,
  relatedIds,
  searchNodes,
} from "./graph-navigation";

function node(id: string, overrides: Partial<NodeOut> = {}): NodeOut {
  return {
    id,
    kind: "concept",
    title: id,
    description: `${id} appears in the syllabus.`,
    parent_id: null,
    confidence: 0.9,
    origin: "analyst",
    order_index: 0,
    source_span: null,
    ...overrides,
  };
}

function edge(
  id: string,
  prerequisite_node_id: string,
  dependent_node_id: string,
  status: EdgeOut["status"] = "accepted",
): EdgeOut {
  return {
    id,
    prerequisite_node_id,
    dependent_node_id,
    rationale: "Builds on earlier material.",
    confidence: 0.9,
    origin: "analyst",
    status,
    source_span: null,
  };
}

function graph(nodes: NodeOut[], edges: EdgeOut[]): GraphOut {
  return {
    id: "g1",
    title: "Graph",
    status: "published",
    document: null,
    published_version_number: 1,
    version: {
      id: "v1",
      version_number: 1,
      status: "published",
      published_at: "now",
      created_at: "now",
    },
    nodes,
    edges,
    validation: { valid: true, issues: [] },
  };
}

function fixture(): GraphOut {
  return graph(
    [
      node("unit-a", { kind: "unit", title: "Algebra", order_index: 0 }),
      node("topic-eq", { kind: "topic", title: "Equations", parent_id: "unit-a" }),
      node("linear", { title: "Linear equations", parent_id: "topic-eq", order_index: 0 }),
      node("quadratic", { title: "Quadratic equations", parent_id: "topic-eq", order_index: 1 }),
      node("unit-g", { kind: "unit", title: "Geometry", order_index: 1 }),
      node("triangles", { title: "Triangles", parent_id: "unit-g" }),
    ],
    [
      edge("e1", "linear", "quadratic"),
      edge("e2", "triangles", "unit-g", "rejected"),
    ],
  );
}

describe("graph navigation helpers", () => {
  it("indexes modules, depths, and accepted relationship counts", () => {
    const index = buildGraphIndex(fixture());
    expect(index.moduleIds.get("linear")).toBe("unit-a");
    expect(index.moduleIds.get("triangles")).toBe("unit-g");
    expect(index.depths.get("linear")).toBe(2);
    expect(index.prerequisiteCounts.get("quadratic")).toBe(1);
    expect(index.dependentCounts.get("linear")).toBe(1);
    expect(index.prerequisiteCounts.get("unit-g")).toBeUndefined();
  });

  it("searches titles case-insensitively and scopes results to a module", () => {
    const syllabus = fixture();
    expect(searchNodes(syllabus, "QUADRATIC").map((item) => item.id)).toEqual(["quadratic"]);
    expect(searchNodes(syllabus, "", "unit-g").map((item) => item.id)).toEqual([
      "unit-g",
      "triangles",
    ]);
    expect(searchNodes(syllabus, "linear", "unit-g")).toEqual([]);
  });

  it("finds directed relationships while ignoring rejected edges", () => {
    const links = relatedIds(fixture(), "linear");
    expect([...links.prerequisiteIds]).toEqual([]);
    expect([...links.dependentIds]).toEqual(["quadratic"]);
    expect([...relatedIds(fixture(), "unit-g").dependentIds]).toEqual([]);
  });

  it("lays out hierarchy and prerequisite edges with selection roles", () => {
    const { nodes, edges } = layoutGraph(fixture(), {
      selectedNodeId: "quadratic",
      prerequisiteIds: new Set(["linear"]),
      dependentIds: new Set(),
      visibleNodeIds: new Set(["unit-a", "topic-eq", "linear", "quadratic"]),
    });

    expect(nodes.map((item) => item.id)).toEqual([
      "unit-a",
      "topic-eq",
      "linear",
      "quadratic",
    ]);
    expect(nodes.find((item) => item.id === "quadratic")?.data.role).toBe("selected");
    expect(nodes.find((item) => item.id === "linear")?.data.role).toBe("prerequisite");
    expect(nodes.find((item) => item.id === "quadratic")?.data.moduleTitle).toBe("Algebra");
    expect(edges.some((item) => item.id === "hierarchy-unit-a-topic-eq")).toBe(true);
    expect(edges.some((item) => item.id === "prerequisite-e1")).toBe(true);
    expect(edges.some((item) => item.id === "prerequisite-e2")).toBe(false);
    expect(edges.find((item) => item.id === "prerequisite-e1")?.data?.relation).toBe(
      "prerequisite",
    );
  });

  it("exposes local completion state on laid-out nodes", () => {
    const onToggleComplete = () => undefined;
    const { nodes } = layoutGraph(fixture(), {
      completedIds: new Set(["linear"]),
      onToggleComplete,
    });
    const completed = nodes.find((item) => item.id === "linear");
    const pending = nodes.find((item) => item.id === "quadratic");

    expect(completed?.data.completed).toBe(true);
    expect(completed?.data.onToggleComplete).toBe(onToggleComplete);
    expect(pending?.data.completed).toBe(false);
  });

  it("places hierarchy and prerequisite sources above their targets", () => {
    const { nodes, edges } = layoutGraph(fixture());
    const positions = new Map(nodes.map((item) => [item.id, item.position.y]));

    for (const item of edges) {
      expect(positions.get(item.source)!).toBeLessThan(positions.get(item.target)!);
    }
  });

  it("preserves every node and non-rejected edge in an expanded DAG", () => {
    const syllabus = fixture();
    const { nodes, edges } = layoutGraph(syllabus);

    expect(nodes.map((item) => item.id).sort()).toEqual(syllabus.nodes.map((item) => item.id).sort());
    expect(new Set(nodes.map((item) => item.id)).size).toBe(nodes.length);
    expect(edges).toHaveLength(5);
    expect(edges.filter((item) => item.data?.relation === "hierarchy")).toHaveLength(4);
    expect(edges.filter((item) => item.data?.relation === "prerequisite")).toHaveLength(1);
  });

  it("ranks multi-parent prerequisites below every prerequisite", () => {
    const syllabus = graph(
      [
        node("unit", { kind: "unit", title: "Foundations" }),
        node("topic", { kind: "topic", title: "Relations", parent_id: "unit" }),
        node("a", { title: "Ratios", parent_id: "topic", order_index: 0 }),
        node("b", { title: "Fractions", parent_id: "topic", order_index: 1 }),
        node("c", { title: "Proportions", parent_id: "topic", order_index: 2 }),
        node("d", { title: "Scaling", parent_id: "topic", order_index: 3 }),
      ],
      [edge("m1", "a", "c"), edge("m2", "b", "c"), edge("m3", "c", "d")],
    );
    const ranks = rankNodes(syllabus);
    const { nodes, edges } = layoutGraph(syllabus);
    const positions = new Map(nodes.map((item) => [item.id, item.position.y]));

    expect(ranks.get("c")!).toBeGreaterThan(ranks.get("a")!);
    expect(ranks.get("c")!).toBeGreaterThan(ranks.get("b")!);
    expect(ranks.get("d")!).toBeGreaterThan(ranks.get("c")!);
    expect(positions.get("c")!).toBeGreaterThan(positions.get("a")!);
    expect(positions.get("c")!).toBeGreaterThan(positions.get("b")!);
    expect(edges.filter((item) => item.data?.relation === "prerequisite")).toHaveLength(3);
    expect(edges.map((item) => item.id)).toContain("prerequisite-m1");
    expect(edges.map((item) => item.id)).toContain("prerequisite-m2");
  });

  it("collapses a topic group without duplicating headers or losing cross-group edges", () => {
    const syllabus = graph(fixture().nodes, [edge("e1", "linear", "quadratic"), edge("e3", "linear", "triangles")]);
    const { nodes, edges } = layoutGraph(syllabus, {
      collapsedGroupIds: new Set(["topic-eq"]),
    });
    const ids = nodes.map((item) => item.id);

    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("topic-eq");
    expect(ids).not.toContain("linear");
    expect(ids).not.toContain("quadratic");
    expect(nodes.find((item) => item.id === "topic-eq")?.data.group?.collapsed).toBe(true);
    expect(nodes.find((item) => item.id === "topic-eq")?.data.group?.hiddenCount).toBe(2);
    expect(edges.map((item) => item.id)).toContain("prerequisite-e3");
    expect(edges.find((item) => item.id === "prerequisite-e3")?.source).toBe("topic-eq");
    expect(edges.find((item) => item.id === "prerequisite-e3")?.target).toBe("triangles");
    expect(edges.map((item) => item.id)).not.toContain("prerequisite-e1");
  });

  it("ignores prerequisite edges whose endpoints are not in the laid-out graph", () => {
    const syllabus = graph(
      [node("unit", { kind: "unit", title: "Foundations" }), node("a", { parent_id: "unit" })],
      [edge("orphan", "missing", "a")],
    );

    const { edges } = layoutGraph(syllabus);

    expect(edges.map((item) => item.id)).toEqual(["hierarchy-unit-a"]);
  });

  it("keeps a large graph readable without overlapping node positions", () => {
    const leaves = Array.from({ length: 36 }, (_, index) =>
      node(`concept-${index}`, {
        title: `Concept ${String(index).padStart(2, "0")}`,
        parent_id: `topic-${Math.floor(index / 12) + 1}`,
        order_index: index % 12,
      }),
    );
    const syllabus = graph(
      [
        node("unit", { kind: "unit", title: "Large unit", order_index: 0 }),
        ...[1, 2, 3].map((number) =>
          node(`topic-${number}`, {
            kind: "topic",
            title: `Topic ${number}`,
            parent_id: "unit",
            order_index: number - 1,
          }),
        ),
        ...leaves,
      ],
      [
        edge("span-1", "concept-0", "concept-12"),
        edge("span-2", "concept-1", "concept-13"),
        edge("chain-1", "concept-12", "concept-24"),
        edge("chain-2", "concept-13", "concept-25"),
        edge("chain-3", "concept-2", "concept-26"),
        edge("chain-4", "concept-14", "concept-27"),
      ],
    );

    const { nodes, edges } = layoutGraph(syllabus);
    const positions = new Set(nodes.map((item) => `${item.position.x}:${item.position.y}`));

    expect(nodes).toHaveLength(40);
    expect(new Set(nodes.map((item) => item.id)).size).toBe(nodes.length);
    expect(positions.size).toBe(nodes.length);
    expect(edges).toHaveLength(45);
    expect(edges.filter((item) => item.data?.relation === "hierarchy")).toHaveLength(39);
    expect(edges.filter((item) => item.data?.relation === "prerequisite")).toHaveLength(6);
    for (const item of edges) {
      const source = nodes.find((candidate) => candidate.id === item.source)!;
      const target = nodes.find((candidate) => candidate.id === item.target)!;
      expect(source.position.y).toBeLessThan(target.position.y);
    }
  });
});
