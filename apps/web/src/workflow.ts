import type { FormSchema, Question, GraphNode } from "./api";

// Rebuild only simple chains. Preserve authored branching and route new questions
// through the common exit, keeping the labels on the incoming edges.
export function updateQuestions(schema: FormSchema, questions: Question[]): FormSchema {
  const { nodes, edges } = schema.graph;
  const start = nodes.find(n => n.type === "start");
  const end = nodes.find(n => n.type === "submit");
  const byId = new Map(questions.map(q => [q.id, q]));
  const removed = new Set(nodes.filter(n => n.type === "question" && !byId.has(n.questionId!)).map(n => n.id));
  const current = nodes.filter(n => !removed.has(n.id)).map(n =>
    n.questionId && byId.has(n.questionId) ? {...n, label: byId.get(n.questionId)!.label} : n);
  const added: GraphNode[] = questions.filter(q => !current.some(n => n.questionId === q.id))
    .map(q => ({id: "n_" + q.id, type: "question", label: q.label, questionId: q.id}));
  const all = [...current, ...added];
  const chain = start && end && !nodes.some(n => n.type === "condition") &&
    nodes.every(n => edges.filter(e => e.source === n.id).length <= 1 && edges.filter(e => e.target === n.id).length <= 1);
  if (chain) {
    const ordered = [start, ...questions.map(q => all.find(n => n.questionId === q.id)!), end];
    return {...schema, questions, graph: {
      nodes: ordered.map((n,i) => ({...n, position: {x: 200, y: i * 120}})),
      edges: ordered.slice(1).map((n,i) => ({id: "to_" + n.id, source: ordered[i].id, target: n.id})),
    }};
  }
  let links = edges.filter(e => !removed.has(e.source)).flatMap(e => {
    if (!removed.has(e.target)) return [e];
    return edges.filter(next => next.source === e.target).map(next => ({...e, id: crypto.randomUUID(), target: next.target}));
  });
  if (end) for (const n of added) {
    n.position = end.position;
    links = links.map(e => e.target === end.id ? {...e, target: n.id} : e);
    links.push({id: "to_" + end.id + n.id, source: n.id, target: end.id});
  }
  return {...schema, questions, graph: {nodes: all.map(n => n === end && added.length ?
    {...n, position: {x: n.position?.x ?? 0, y: (n.position?.y ?? 0) + 140}} : n), edges: links}};
}
