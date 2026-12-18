import { RE2JS } from "re2js";
import { FormGraph, validateGraph } from "./graph.js";
import { parseExpression, typeCheck, type FieldType } from "./expression.js";
import type { FormSchema } from "./types.js";

export function publishErrors(schema: FormSchema): string[] {
  const { questions, graph } = schema;
  const errors = validateGraph(schema).map(i => i.message);
  const g = new FormGraph(graph);
  const fields: Record<string, FieldType> = Object.create(null);
  const ids = new Set<string>();
  const refs = new Set<string>();
  const unique = (values: string[]) => new Set(values).size === values.length;
  if (!schema.title.trim() || !questions.length) errors.push("Provide a title and at least one question.");
  for (const q of questions) {
    if (ids.has(q.id) || q.key in fields || q.key in Object.prototype || /^(and|or|not|true|false)$/i.test(q.key))
      errors.push(`Duplicate or reserved question identifier: ${q.key}`);
    ids.add(q.id);
    fields[q.key] = q.type === "number" ? "number" : q.type === "boolean" ? "boolean" : "string";
    if (!q.label.trim()) errors.push(`Provide a label for ${q.key}`);
    if (["radio","single_choice","multi_choice"].includes(q.type) &&
        (!q.options?.length || !unique(q.options) || q.options.some(o => !o.trim())))
      errors.push(`Provide unique, nonempty options for ${q.key}`);
    const v = q.validation;
    if ((v?.min ?? -Infinity) > (v?.max ?? Infinity) || (v?.minLength ?? 0) > (v?.maxLength ?? Infinity))
      errors.push(`Invalid range for ${q.key}`);
    if (v?.pattern) try { RE2JS.compile(v.pattern); } catch { errors.push(`Invalid RE2 pattern for ${q.key}`); }
  }
  function check(label: string, source?: string) {
    if (!source) return;
    try {
      for (const error of typeCheck(parseExpression(source), fields)) errors.push(label + ": " + error.message);
    } catch (err) { errors.push(label + ": " + String(err)); }
  }
  for (const q of questions) {
    check(q.key, q.visibleWhen);
    check(q.key, q.validation?.customRule);
  }
  if (g.nodes.size !== graph.nodes.length || !unique(graph.edges.map(e => e.id))) errors.push("Duplicate graph IDs.");
  if (graph.edges.some(e => !g.nodes.has(e.source) || !g.nodes.has(e.target))) errors.push("Remove dangling connections.");
  for (const kind of ["start","submit"])
    if (graph.nodes.filter(n => n.type === kind).length !== 1) errors.push("Expected exactly one " + kind);
  const start = g.startNode();
  const reachable = start && g.reachableFrom(start.id);
  for (const n of graph.nodes) {
    if (!reachable?.has(n.id)) errors.push("Unreachable node: " + n.label);
    const out = g.outgoing.get(n.id)!;
    if (n.type === "submit" && out.length) errors.push("Submit must be terminal.");
    if (n.type === "condition") {
      if (out.length !== 2) errors.push("Expected exactly two branches for " + n.label);
      check(n.label, n.expression);
    }
    if (n.type === "question" && n.questionId) {
      if (refs.has(n.questionId)) errors.push("Repeated question: " + n.label);
      refs.add(n.questionId);
    }
  }
  for (const q of questions) if (!refs.has(q.id)) errors.push("Missing workflow node for " + q.key);
  return [...new Set(errors)];
}
