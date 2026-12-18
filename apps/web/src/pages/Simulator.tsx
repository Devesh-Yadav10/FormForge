import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, type Answers, type Form, type TraceNode } from "../api";
import { QuestionInput, TraceView } from "../components/QuestionInput";

interface Simulation {
  activeKeys: string[];
  hidden: { key: string; reason: string }[];
  conditionTraces: { nodeId: string; label: string; expression: string; result: boolean | "NOT_EVALUATED"; trace?: TraceNode }[];
  ruleTraces: { key: string; label: string; expression: string; result: boolean; trace?: TraceNode; error?: string }[];
  validation: { valid: boolean; errors: { key: string; message: string }[] };
}

/**
 * Execution simulator. Every keystroke re-runs the answers through the
 * backend engines (POST /simulate) — the frontend never re-implements the
 * conditional logic, it only renders what the engine decided and why.
 */
export function SimulatorPage() {
  const { id } = useParams();
  const [form, setForm] = useState<Form | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [sim, setSim] = useState<Simulation | null>(null);

  useEffect(() => {
    void api<{ form: Form }>(`/api/forms/${id}`).then((r) => setForm(r.form));
  }, [id]);

  useEffect(() => {
    if (!form) return;
    let cancelled = false;
    const t = setTimeout(() => {
      void api<Simulation>(`/api/forms/${id}/simulate`, {
        method: "POST", body: JSON.stringify({ answers }),
      }).then(r => { if (!cancelled) setSim(r); }).catch(() => undefined);
    }, 150);
    return () => {cancelled = true; clearTimeout(t);};
  }, [answers, form, id]);

  if (!form) return <main><p>Loading…</p></main>;
  const active = new Set(sim?.activeKeys ?? form.draftSchema.questions.map((q) => q.key));

  return (
    <main>
      <p><Link to={`/forms/${id}/build`}>← Builder</Link></p>
      <h1>Execution simulator — {form.title}</h1>
      <p className="muted">Enter sample answers. Visibility, branch decisions and validation
        are computed by the backend graph + rule engines, with a full trace.</p>
      <div className="grid2">
        <section className="card">
          <h2>Sample answers</h2>
          {form.draftSchema.questions.filter((q) => active.has(q.key)).map((q) => (
            <QuestionInput key={q.id} question={q} value={answers[q.key]}
              onChange={(v) => setAnswers({ ...answers, [q.key]: v })} />
          ))}
          {sim && sim.hidden.length > 0 && (
            <>
              <h3>Hidden questions</h3>
              <ul>{sim.hidden.map((h) => <li key={h.key}><code>{h.key}</code> — {h.reason}</li>)}</ul>
            </>
          )}
          {sim && (
            <p className={sim.validation.valid ? "notice" : "error"}>
              {sim.validation.valid
                ? "✓ These answers would pass validation."
                : sim.validation.errors.map((e) => e.message).join(" · ")}
            </p>
          )}
        </section>
        <section className="card">
          <h2>Execution trace</h2>
          {sim?.conditionTraces.map((c) => (
            <div key={c.nodeId}>
              <p><strong>{c.label}</strong> <code>{c.expression}</code>{" "}
                <span className={`badge ${String(c.result).toLowerCase()}`}>
                  {c.result === "NOT_EVALUATED" ? "NOT EVALUATED" : c.result ? "TRUE → YES branch" : "FALSE → NO branch"}
                </span></p>
              {c.trace && <ul className="trace"><TraceView trace={c.trace} /></ul>}
            </div>
          ))}
          {sim?.ruleTraces.map((r) => (
            <div key={r.key}>
              <p><strong>{r.label}</strong> visibleWhen <code>{r.expression}</code>{" "}
                <span className={`badge ${r.result ? "true" : "false"}`}>{r.result ? "TRUE" : "FALSE"}</span></p>
              {r.error && <p className="error">{r.error}</p>}
              {r.trace && <ul className="trace"><TraceView trace={r.trace} /></ul>}
            </div>
          ))}
          {!sim && <p className="muted">Waiting for the engine…</p>}
        </section>
      </div>
    </main>
  );
}
