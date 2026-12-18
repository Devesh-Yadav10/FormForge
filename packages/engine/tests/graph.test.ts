import { describe, expect, it } from "vitest";
import {
  FormGraph, validateGraph, evaluateActiveQuestions, affectedByChange,
} from "../src/graph.js";
import type { FormSchema } from "../src/types.js";

const schema: FormSchema = {
  title: "Job application",
  questions: [
    { id: "q1", key: "has_experience", label: "Previous experience?", type: "boolean", required: true },
    { id: "q2", key: "years", label: "Years of experience", type: "number" },
    { id: "q3", key: "previous_company", label: "Previous company", type: "text", visibleWhen: "years > 3" },
    { id: "q4", key: "college", label: "College", type: "text" },
  ],
  graph: {
    nodes: [
      { id: "start", type: "start", label: "Start" },
      { id: "n1", type: "question", label: "Experience?", questionId: "q1" },
      { id: "c1", type: "condition", label: "Has experience", expression: "has_experience == true" },
      { id: "n2", type: "question", label: "Years", questionId: "q2" },
      { id: "n3", type: "question", label: "Previous company", questionId: "q3" },
      { id: "n4", type: "question", label: "College", questionId: "q4" },
      { id: "submit", type: "submit", label: "Submit" },
    ],
    edges: [
      { id: "e1", source: "start", target: "n1" },
      { id: "e2", source: "n1", target: "c1" },
      { id: "e3", source: "c1", target: "n2", label: "YES" },
      { id: "e4", source: "c1", target: "n4", label: "NO" },
      { id: "e5", source: "n2", target: "n3" },
      { id: "e6", source: "n3", target: "submit" },
      { id: "e7", source: "n4", target: "submit" },
    ],
  },
};

describe("graph engine", () => {
  it("validates a well-formed graph cleanly", () => {
    expect(validateGraph(schema)).toEqual([]);
  });

  it("detects a cycle and returns its path", () => {
    const cyclic: FormSchema = {
      ...schema,
      graph: { ...schema.graph, edges: [...schema.graph.edges, { id: "back", source: "n3", target: "n1" }] },
    };
    const cycle = new FormGraph(cyclic.graph).findCycle();
    expect(cycle).not.toBeNull();
    expect(cycle![0]).toBe(cycle![cycle!.length - 1]);
    expect(validateGraph(cyclic).some((i) => i.code === "CYCLE")).toBe(true);
    expect(new FormGraph(cyclic.graph).topologicalOrder()).toBeNull();
  });

  it("topologically orders an acyclic graph", () => {
    const order = new FormGraph(schema.graph).topologicalOrder()!;
    expect(order.indexOf("start")).toBeLessThan(order.indexOf("n1"));
    expect(order.indexOf("c1")).toBeLessThan(order.indexOf("n2"));
    expect(order.indexOf("n4")).toBeLessThan(order.indexOf("submit"));
  });

  it("finds unreachable questions and dead ends", () => {
    const broken: FormSchema = {
      ...schema,
      questions: [...schema.questions, { id: "q9", key: "orphan", label: "Orphan", type: "text" }],
      graph: {
        nodes: [...schema.graph.nodes, { id: "n9", type: "question", label: "Orphan", questionId: "q9" }],
        edges: schema.graph.edges,
      },
    };
    const codes = validateGraph(broken).map((i) => i.code);
    expect(codes).toContain("UNREACHABLE_QUESTION");
    expect(codes).toContain("DEAD_END");
  });

  it("activates only the taken branch, plus visibleWhen rules", () => {
    const senior = evaluateActiveQuestions(schema, { has_experience: true, years: 5 });
    expect(senior.activeKeys).toEqual(["has_experience", "years", "previous_company"]);
    expect(senior.conditionTraces[0].result).toBe(true);

    const junior = evaluateActiveQuestions(schema, { has_experience: true, years: 2 });
    expect(junior.activeKeys).toEqual(["has_experience", "years"]);
    expect(junior.hidden.find((h) => h.key === "previous_company")?.reason).toMatch(/years > 3/);

    const fresher = evaluateActiveQuestions(schema, { has_experience: false });
    expect(fresher.activeKeys).toEqual(["has_experience", "college"]);
  });

  it("resolves which questions a changed answer affects", () => {
    expect(affectedByChange(schema, "years")).toContain("previous_company");
    expect(affectedByChange(schema, "has_experience")).toEqual(
      expect.arrayContaining(["years", "previous_company", "college"]),
    );
  });
});
