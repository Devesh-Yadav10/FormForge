import { useState } from "react";
import { api, ApiError, type TraceNode } from "../api";
import { TraceView } from "../components/QuestionInput";

const EXAMPLES = [
  '(age >= 18 AND country == "India") OR (experience > 3)',
  "has_experience == true AND years_experience > 3",
  "NOT (age < 18)",
];

/** Try rule expressions against sample answers; parsing/evaluation is backend-side. */
export function RulesPlaygroundPage() {
  const [expression, setExpression] = useState(EXAMPLES[0]);
  const [answersJson, setAnswersJson] = useState(
    JSON.stringify({ age: 21, country: "India", experience: 2, has_experience: true, years_experience: 5 }, null, 2),
  );
  const [result, setResult] = useState<{ value: boolean; trace: TraceNode; typeErrors: { message: string }[] } | null>(null);
  const [error, setError] = useState("");

  const run = async () => {
    setError("");
    let answers: Record<string, unknown>;
    try { answers = JSON.parse(answersJson) as Record<string, unknown>; }
    catch { setError("Answers must be valid JSON"); return; }
    const fieldTypes = Object.fromEntries(
      Object.entries(answers).map(([k, v]) => [k, typeof v === "number" ? "number" : typeof v === "boolean" ? "boolean" : "string"]),
    );
    try {
      const r = await api<{ value: boolean; trace: TraceNode; typeErrors: { message: string }[] }>(
        "/api/rules/evaluate",
        { method: "POST", body: JSON.stringify({ expression, answers, fieldTypes }) },
      );
      setResult(r);
    } catch (err) {
      setResult(null);
      setError(err instanceof ApiError ? err.message : "Evaluation failed");
    }
  };

  return (
    <main>
      <h1>Rules playground</h1>
      <p className="muted">The hand-written expression engine: tokenizer → recursive-descent parser →
        AST → type checker → short-circuit evaluator with trace.</p>
      <div className="row wrap">
        {EXAMPLES.map((e) => (
          <button key={e} type="button" className="chip" onClick={() => setExpression(e)}><code>{e}</code></button>
        ))}
      </div>
      <label className="field"><span>Expression</span>
        <input value={expression} onChange={(e) => setExpression(e.target.value)} /></label>
      <label className="field"><span>Answers (JSON)</span>
        <textarea rows={6} value={answersJson} onChange={(e) => setAnswersJson(e.target.value)} /></label>
      <button type="button" className="primary" onClick={run}>Evaluate</button>
      {error && <p className="error">{error}</p>}
      {result && (
        <section className="card">
          <p>Result: <span className={`badge ${result.value ? "true" : "false"}`}>{String(result.value).toUpperCase()}</span></p>
          {result.typeErrors.length > 0 && (
            <ul className="error">{result.typeErrors.map((t, i) => <li key={i}>{t.message}</li>)}</ul>
          )}
          <ul className="trace"><TraceView trace={result.trace} /></ul>
        </section>
      )}
    </main>
  );
}
