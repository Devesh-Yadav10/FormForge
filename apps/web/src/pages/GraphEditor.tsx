import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ReactFlow, Background, Controls, addEdge,
  useEdgesState, useNodesState,
  type Connection, type Edge, type Node,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useTheme } from "../components/Theme";
import { api, type Form } from "../api";

type NodeData = { label: string; kind: string; questionId?: string; expression?: string };
type FlowNode = Node<NodeData>;

const KIND_STYLE: Record<string, React.CSSProperties> = {
  start: { background: "#dcfce7", border: "1px solid #16a34a" },
  submit: { background: "#fee2e2", border: "1px solid #dc2626" },
  condition: { background: "#fef9c3", border: "1px solid #ca8a04" },
  question: { background: "#dbeafe", border: "1px solid #2563eb" },
};

/**
 * Visual workflow editor (React Flow). The canvas is only the editor — cycle
 * detection, unreachable-question checks and branch validation all run in the
 * backend graph engine via POST /validate-graph.
 */
export function GraphEditorPage() {
  const { dark } = useTheme();
  const { id } = useParams();
  const [form, setForm] = useState<Form | null>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [selected, setSelected] = useState<FlowNode | null>(null);
  const [issues, setIssues] = useState<{ code: string; message: string }[]>([]);
  const [message, setMessage] = useState("");

  useEffect(() => {
    void api<{ form: Form }>(`/api/forms/${id}`).then(({ form: f }) => {
      setForm(f);
      setNodes(f.draftSchema.graph.nodes.map((n) => ({
        id: n.id, deletable: n.type === "condition", position: n.position ?? { x: 0, y: 0 },
        data: { label: `${n.label}${n.type === "condition" && n.expression ? `\n${n.expression}` : ""}`,
          kind: n.type, questionId: n.questionId, expression: n.expression },
        style: { ...KIND_STYLE[n.type], color:"#172033", borderRadius: 8, padding: 6, fontSize: 12, whiteSpace: "pre-line" },
      })));
      setEdges(f.draftSchema.graph.edges.map((e) => ({
        id: e.id, source: e.source, target: e.target, label: e.label, animated: e.label === "YES",
      })));
    });
  }, [id, setNodes, setEdges]);

  const onConnect = useCallback((connection: Connection) => {
    const label = window.prompt("Edge label (YES / NO for condition branches, blank otherwise):", "") ?? "";
    setEdges((eds) => addEdge({
      ...connection, id: `e_${Date.now()}`, label: label.toUpperCase() || undefined,
    }, eds));
  }, [setEdges]);

  const schema = useMemo(() => {
    if (!form) return null;
    return {
      ...form.draftSchema,
      graph: {
        nodes: nodes.map((n) => ({
          id: n.id,
          type: n.data.kind as Form["draftSchema"]["graph"]["nodes"][number]["type"],
          label: n.data.label.split("\n")[0],
          questionId: n.data.questionId,
          expression: n.data.expression,
          position: n.position,
        })),
        edges: edges.map((e) => ({
          id: e.id, source: e.source, target: e.target,
          label: typeof e.label === "string" ? e.label : undefined,
        })),
      },
    };
  }, [form, nodes, edges]);

  const validate = async () => {
    if (!schema) return;
    const r = await api<{ issues: { code: string; message: string }[] }>(
      `/api/forms/${id}/validate-graph`,
      { method: "POST", body: JSON.stringify({ schema }) },
    );
    setIssues(r.issues);
    setMessage(r.issues.length === 0 ? "Graph is valid: no cycles, no unreachable questions, no dead ends." : "");
  };

  const save = async () => {
    if (!form || !schema) return;
    try {
      const r = await api<{ form: Form }>(`/api/forms/${id}/draft`, {
        method: "PUT", body: JSON.stringify({ schema, revision: form.revision }),
      });
      setForm(r.form);
      setMessage(`Saved (revision ${r.form.revision}).`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Save failed");
    }
  };

  const addCondition = () => {
    const expression = window.prompt("Condition rule, e.g. years_experience > 3", "") ?? "";
    if (!expression) return;
    const nid = `c_${Date.now()}`;
    setNodes((ns) => [...ns, {
      id: nid, position: { x: 300, y: 80 },
      data: { label: `Condition\n${expression}`, kind: "condition", expression },
      style: { ...KIND_STYLE.condition, color:"#172033", borderRadius: 8, padding: 6, fontSize: 12, whiteSpace: "pre-line" },
    }]);
  };

  if (!form) return <main><p>Loading…</p></main>;
  return (
    <main className="wide">
      <p><Link to={`/forms/${id}/build`}>← Builder</Link></p>
      <h1>Workflow graph — {form.title}</h1>
      <p className="muted">Double-click conditions to edit. Drag nodes, connect them, label condition branches YES/NO.
        Validation (cycles, unreachable questions, dead ends) runs on the backend.</p>
      <div className="row">
        <button type="button" onClick={addCondition}>+ Condition node</button>
        <button type="button" onClick={validate}>Validate graph</button>
        <button type="button" className="primary" onClick={save}>Save graph</button>
        {selected && <span className="muted">Selected: {selected.data.label.split("\n")[0]} ({selected.data.kind})</span>}
      </div>
      {message && <p className="notice">{message}</p>}
      {issues.length > 0 && (
        <ul className="error">{issues.map((i, ix) => <li key={ix}><code>{i.code}</code> {i.message}</li>)}</ul>
      )}
      <div style={{ height: "65vh", border: "1px solid #e5e7eb", borderRadius: 12 }}>
        <ReactFlow colorMode={dark ? "dark" : "light"} nodes={nodes} edges={edges} onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange} onConnect={onConnect} fitView
          onNodeDoubleClick={(_, node) => {
            if (node.data.kind !== "condition") return;
            const expression = window.prompt("Edit condition", String(node.data.expression))?.trim();
            if (expression) setNodes(ns => ns.map(n => n.id !== node.id ? n : {...n,
              data: {...n.data, expression, label: "Condition\n" + expression}}));
          }}
          onNodeClick={(_, node) => setSelected(node as FlowNode)}
          deleteKeyCode={["Backspace", "Delete"]}>
          <Background />
          <Controls />
        </ReactFlow>
      </div>
    </main>
  );
}
