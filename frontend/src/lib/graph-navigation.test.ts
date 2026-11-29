import { describe, expect, it } from "vitest";

import type { GraphOut, NodeOut } from "./api";
import { buildGraphIndex, layoutGraph, relatedIds, searchNodes } from "./graph-navigation";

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

function fixture(): GraphOut {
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
    nodes: [
      node("unit-a", { kind: "unit", title: "Algebra", order_index: 0 }),
      node("topic-eq", { kind: "topic", title: "Equations", parent_id: "unit-a" }),
      node("linear", { title: "Linear equations", parent_id: "topic-eq", order_index: 0 }),
      node("quadratic", { title: "Quadratic equations", parent_id: "topic-eq", order_index: 1 }),
      node("unit-g", { kind: "unit", title: "Geometry", order_index: 1 }),
      node("triangles", { title: "Triangles", parent_id: "unit-g" }),
    ],
    edges: [
      {
        id: "e1",
        prerequisite_node_id: "linear",
        dependent_node_id: "quadratic",
        rationale: "Builds on linear equations.",
        confidence: 0.9,
        origin: "analyst",
        status: "accepted",
        source_span: null,
      },
      {
        id: "e2",
        prerequisite_node_id: "triangles",
        dependent_node_id: "unit-g",
        rationale: "Rejected relation.",
        confidence: 0.4,
        origin: "analyst",
        status: "rejected",
        source_span: null,
      },
    ],
    validation: { valid: true, issues: [] },
  };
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
    const graph = fixture();
    expect(searchNodes(graph, "QUADRATIC").map((item) => item.id)).toEqual(["quadratic"]);
    expect(searchNodes(graph, "", "unit-g").map((item) => item.id)).toEqual([
      "unit-g",
      "triangles",
    ]);
    expect(searchNodes(graph, "linear", "unit-g")).toEqual([]);
  });

  it("finds directed relationships while ignoring rejected edges", () => {
    const links = relatedIds(fixture(), "linear");
    expect([...links.prerequisiteIds]).toEqual([]);
    expect([...links.dependentIds]).toEqual(["quadratic"]);
    expect([...relatedIds(fixture(), "unit-g").dependentIds]).toEqual([]);
  });

  it("lays out hierarchy and prerequisite edges with selection roles", () => {
    const graph = fixture();
    const { nodes, edges } = layoutGraph(graph, {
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
    expect(edges.some((edge) => edge.id === "hierarchy-unit-a-topic-eq")).toBe(true);
    expect(edges.some((edge) => edge.id === "prerequisite-e1")).toBe(true);
    expect(edges.some((edge) => edge.id === "prerequisite-e2")).toBe(false);
    expect(edges.find((edge) => edge.id === "prerequisite-e1")?.data?.relation).toBe(
      "prerequisite",
    );
  });
});
