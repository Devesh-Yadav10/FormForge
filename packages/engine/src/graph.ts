/**
 * Hand-written directed-graph engine for form workflows.
 *
 * A form's conditional logic is a directed graph: question nodes, condition
 * nodes (rule expressions with YES/NO outgoing edges), a start node and a
 * submit node. All algorithms here are implemented from scratch:
 * DFS cycle detection (with the cycle path), Kahn topological sort,
 * reachability / unreachable detection, dead-end detection, dependency
 * resolution from rule expressions, and answer-driven active-question
 * evaluation.
 */
import type { Answers, FormSchema, GraphEdge, GraphNode, WorkflowGraph } from "./types.js";
import { collectFields, evaluateExpression, parseExpression, ParseError, type TraceNode } from "./expression.js";

export class FormGraph {
  readonly nodes = new Map<string, GraphNode>();
  readonly outgoing = new Map<string, GraphEdge[]>();
  readonly incoming = new Map<string, GraphEdge[]>();

  constructor(graph: WorkflowGraph) {
    for (const n of graph.nodes) { this.nodes.set(n.id, n); this.outgoing.set(n.id, []); this.incoming.set(n.id, []); }
    for (const e of graph.edges) {
      if (!this.nodes.has(e.source) || !this.nodes.has(e.target)) continue;
      this.outgoing.get(e.source)!.push(e);
      this.incoming.get(e.target)!.push(e);
    }
  }

  startNode(): GraphNode | undefined {
    return [...this.nodes.values()].find((n) => n.type === "start")
      ?? [...this.nodes.values()].find((n) => (this.incoming.get(n.id) ?? []).length === 0);
  }

  /**
   * DFS cycle detection. Returns the cycle as a node-id path
   * (first id repeated at the end), or null when the graph is acyclic.
   * Colouring: WHITE = unvisited, GRAY = on the current DFS stack,
   * BLACK = finished. Reaching a GRAY node means we found a back edge.
   */
  findCycle(): string[] | null {
    const WHITE = 0, GRAY = 1, BLACK = 2;
    const color = new Map<string, number>([...this.nodes.keys()].map((id) => [id, WHITE]));
    const stack: string[] = [];
    let cycle: string[] | null = null;

    const visit = (id: string): void => {
      if (cycle) return;
      color.set(id, GRAY);
      stack.push(id);
      for (const edge of this.outgoing.get(id) ?? []) {
        if (cycle) return;
        const c = color.get(edge.target);
        if (c === GRAY) {
          cycle = [...stack.slice(stack.indexOf(edge.target)), edge.target];
          return;
        }
        if (c === WHITE) visit(edge.target);
      }
      stack.pop();
      color.set(id, BLACK);
    };

    for (const id of this.nodes.keys()) {
      if (cycle) break;
      if (color.get(id) === WHITE) visit(id);
    }
    return cycle;
  }

  /** Kahn's algorithm. Returns node ids in topological order, or null if cyclic. */
  topologicalOrder(): string[] | null {
    const indegree = new Map<string, number>(
      [...this.nodes.keys()].map((id) => [id, (this.incoming.get(id) ?? []).length]),
    );
    const queue = [...indegree.entries()].filter(([, d]) => d === 0).map(([id]) => id);
    const order: string[] = [];
    for (let head = 0; head < queue.length; head++) {
      const id = queue[head];
      order.push(id);
      for (const edge of this.outgoing.get(id) ?? []) {
        const d = indegree.get(edge.target)! - 1;
        indegree.set(edge.target, d);
        if (d === 0) queue.push(edge.target);
      }
    }
    return order.length === this.nodes.size ? order : null;
  }

  /** Nodes reachable from `fromId` following edge direction (BFS). */
  reachableFrom(fromId: string): Set<string> {
    const seen = new Set<string>([fromId]);
    const queue = [fromId];
    for (let head = 0; head < queue.length; head++) {
      const id = queue[head];
      for (const edge of this.outgoing.get(id) ?? [])
        if (!seen.has(edge.target)) { seen.add(edge.target); queue.push(edge.target); }
    }
    return seen;
  }

  /** Question nodes no path from the start node can reach. */
  unreachableQuestions(): GraphNode[] {
    const start = this.startNode();
    if (!start) return [...this.nodes.values()].filter((n) => n.type === "question");
    const reachable = this.reachableFrom(start.id);
    return [...this.nodes.values()].filter((n) => n.type === "question" && !reachable.has(n.id));
  }

  /** Non-submit nodes with no outgoing edge: a respondent would get stuck. */
  deadEnds(): GraphNode[] {
    return [...this.nodes.values()].filter(
      (n) => n.type !== "submit" && (this.outgoing.get(n.id) ?? []).length === 0,
    );
  }
}

export interface GraphIssue {
  code: "CYCLE" | "UNREACHABLE_QUESTION" | "DEAD_END" | "MISSING_BRANCH" |
        "BAD_EXPRESSION" | "UNKNOWN_QUESTION" | "DUPLICATE_EDGE" | "NO_START" | "NO_SUBMIT";
  message: string;
  nodeId?: string;
  cyclePath?: string[];
}

/** Structural validation of a workflow graph against its question list. */
export function validateGraph(schema: FormSchema): GraphIssue[] {
  const issues: GraphIssue[] = [];
  const graph = new FormGraph(schema.graph);
  const questionIds = new Set(schema.questions.map((q) => q.id));

  if (![...graph.nodes.values()].some((n) => n.type === "start"))
    issues.push({ code: "NO_START", message: "Graph has no start node" });
  if (![...graph.nodes.values()].some((n) => n.type === "submit"))
    issues.push({ code: "NO_SUBMIT", message: "Graph has no submit node" });

  const cycle = graph.findCycle();
  if (cycle) issues.push({
    code: "CYCLE",
    message: `Cycle detected: ${cycle.map((id) => graph.nodes.get(id)?.label ?? id).join(" -> ")}`,
    cyclePath: cycle,
  });

  for (const n of graph.unreachableQuestions())
    issues.push({ code: "UNREACHABLE_QUESTION", nodeId: n.id, message: `Question "${n.label}" can never be reached` });
  for (const n of graph.deadEnds())
    issues.push({ code: "DEAD_END", nodeId: n.id, message: `Node "${n.label}" is a dead end (no outgoing edge)` });

  const seenEdges = new Set<string>();
  for (const e of schema.graph.edges) {
    const key = `${e.source}->${e.target}:${e.label ?? ""}`;
    if (seenEdges.has(key)) issues.push({ code: "DUPLICATE_EDGE", message: `Duplicate edge ${key}` });
    seenEdges.add(key);
  }

  for (const n of graph.nodes.values()) {
    if (n.type === "question" && (!n.questionId || !questionIds.has(n.questionId)))
      issues.push({ code: "UNKNOWN_QUESTION", nodeId: n.id, message: `Node "${n.label}" does not reference a known question` });
    if (n.type === "condition") {
      const labels = new Set((graph.outgoing.get(n.id) ?? []).map((e) => (e.label ?? "").toUpperCase()));
      if (!labels.has("YES") || !labels.has("NO"))
        issues.push({ code: "MISSING_BRANCH", nodeId: n.id, message: `Condition "${n.label}" needs both a YES and a NO branch` });
      if (!n.expression?.trim())
        issues.push({ code: "BAD_EXPRESSION", nodeId: n.id, message: `Condition "${n.label}" has no rule expression` });
      else {
        try { parseExpression(n.expression); }
        catch (err) {
          if (err instanceof ParseError)
            issues.push({ code: "BAD_EXPRESSION", nodeId: n.id, message: `Condition "${n.label}": ${err.message}` });
        }
      }
    }
  }
  return issues;
}

/**
 * Dependency resolution: which question keys does each question depend on?
 * Sources: the question's own `visibleWhen` rule, plus every condition node
 * on some path to it. Used to re-evaluate only affected questions when an
 * answer changes, and to order questions so dependencies come first.
 */
export function questionDependencies(schema: FormSchema): Map<string, Set<string>> {
  const deps = new Map<string, Set<string>>(schema.questions.map((q) => [q.key, new Set<string>()]));
  const byId = new Map(schema.questions.map((q) => [q.id, q]));
  for (const q of schema.questions) {
    if (!q.visibleWhen) continue;
    try { for (const f of collectFields(parseExpression(q.visibleWhen))) if (f !== q.key) deps.get(q.key)!.add(f); }
    catch { /* invalid rules are reported by validateGraph / type checking */ }
  }
  const graph = new FormGraph(schema.graph);
  for (const node of graph.nodes.values()) {
    if (node.type !== "condition" || !node.expression) continue;
    let fields: Set<string>;
    try { fields = collectFields(parseExpression(node.expression)); } catch { continue; }
    for (const reachedId of graph.reachableFrom(node.id)) {
      const reached = graph.nodes.get(reachedId);
      const q = reached?.questionId ? byId.get(reached.questionId) : undefined;
      if (q) for (const f of fields) if (f !== q.key) deps.get(q.key)!.add(f);
    }
  }
  return deps;
}

/** Questions whose visibility may change when `changedKey` changes (transitive). */
export function affectedByChange(schema: FormSchema, changedKey: string): string[] {
  const deps = questionDependencies(schema);
  const dependents = new Map<string, string[]>();
  for (const [key, on] of deps) for (const d of on) {
    if (!dependents.has(d)) dependents.set(d, []);
    dependents.get(d)!.push(key);
  }
  const seen = new Set<string>();
  const queue = [changedKey];
  for (let head = 0; head < queue.length; head++) {
    for (const next of dependents.get(queue[head]) ?? [])
      if (!seen.has(next)) { seen.add(next); queue.push(next); }
  }
  return [...seen];
}

export interface ConditionTrace {
  nodeId: string; label: string; expression: string;
  result: boolean | "NOT_EVALUATED"; trace?: TraceNode;
}
export interface ActiveResult {
  /** Question ids currently visible, in form order. */
  activeQuestionIds: string[];
  activeKeys: string[];
  hidden: { questionId: string; key: string; reason: string }[];
  conditionTraces: ConditionTrace[];
}

/**
 * Evaluate which questions are active for a set of answers.
 * Walks the graph from the start node: question nodes activate their
 * question, condition nodes evaluate their rule and follow only the
 * matching YES/NO edge. A question's own `visibleWhen` rule must also pass.
 * Forms without a graph fall back to `visibleWhen` rules alone.
 */
export function evaluateActiveQuestions(schema: FormSchema, answers: Answers): ActiveResult {
  const byId = new Map(schema.questions.map((q) => [q.id, q]));
  const active = new Set<string>();
  const reasons = new Map<string, string>();
  const conditionTraces: ConditionTrace[] = [];
  const graph = new FormGraph(schema.graph);
  const start = graph.startNode();

  const visibleWhenPasses = (qId: string): boolean => {
    const q = byId.get(qId)!;
    if (!q.visibleWhen) return true;
    try {
      const r = evaluateExpression(q.visibleWhen, answers);
      if (!r.value) reasons.set(qId, `Hidden because rule "${q.visibleWhen}" is false`);
      return r.value;
    } catch {
      reasons.set(qId, `Hidden because rule "${q.visibleWhen}" is invalid`);
      return false;
    }
  };

  if (!start || schema.graph.nodes.length === 0) {
    for (const q of schema.questions) if (visibleWhenPasses(q.id)) active.add(q.id);
  } else {
    const visited = new Set<string>();
    const walk = (nodeId: string): void => {
      if (visited.has(nodeId)) return; // guards against cycles at runtime
      visited.add(nodeId);
      const node = graph.nodes.get(nodeId);
      if (!node) return;
      const out = graph.outgoing.get(nodeId) ?? [];
      if (node.type === "question" && node.questionId && byId.has(node.questionId)) {
        if (visibleWhenPasses(node.questionId)) active.add(node.questionId);
      }
      if (node.type === "condition") {
        let result = false;
        try {
          const r = evaluateExpression(node.expression ?? "false", answers);
          result = r.value;
          conditionTraces.push({ nodeId, label: node.label, expression: node.expression ?? "", result, trace: r.trace });
        } catch {
          conditionTraces.push({ nodeId, label: node.label, expression: node.expression ?? "", result: false });
        }
        const branch = result ? "YES" : "NO";
        for (const e of out) if ((e.label ?? "").toUpperCase() === branch) walk(e.target);
        return;
      }
      for (const e of out) walk(e.target);
    };
    walk(start.id);
    for (const node of graph.nodes.values())
      if (node.type === "condition" && !visited.has(node.id))
        conditionTraces.push({ nodeId: node.id, label: node.label, expression: node.expression ?? "", result: "NOT_EVALUATED" });
  }

  const ordered = schema.questions.filter((q) => active.has(q.id));
  return {
    activeQuestionIds: ordered.map((q) => q.id),
    activeKeys: ordered.map((q) => q.key),
    hidden: schema.questions.filter((q) => !active.has(q.id)).map((q) => ({
      questionId: q.id, key: q.key,
      reason: reasons.get(q.id) ?? "Hidden because its branch in the workflow graph was not taken",
    })),
    conditionTraces,
  };
}
