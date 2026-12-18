import type { AnswerValue, Question, TraceNode } from "../api";

/** Renders one question's input for the simulator and the public form page. */
export function QuestionInput({ question, value, onChange }: {
  question: Question;
  value: AnswerValue | undefined;
  onChange: (v: AnswerValue) => void;
}) {
  const q = question;
  return (
    <div className="field" role="group" aria-label={q.label}>
      <span>{q.label}{q.required ? " *" : ""} <code className="key">{q.key}</code></span>
      {q.helpText && <small className="muted">{q.helpText}</small>}
      {q.type === "boolean" && (
        <span className="row">
          <button type="button" className={value === true ? "chip active" : "chip"} onClick={() => onChange(true)}>Yes</button>
          <button type="button" className={value === false ? "chip active" : "chip"} onClick={() => onChange(false)}>No</button>
        </span>
      )}
      {q.type === "radio" && (q.options ?? []).map(o => <label key={o}>
        <input type="radio" name={q.id} aria-label={o} checked={value === o} onChange={() => onChange(o)} /> {o}
      </label>)}
      {q.type === "single_choice" && (
        <select aria-label={q.label} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)}>
          <option value="">Select…</option>
          {(q.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      )}
      {q.type === "multi_choice" && (
        <span className="col">
          {(q.options ?? []).map((o) => {
            const arr = Array.isArray(value) ? value : [];
            return (
              <label key={o} className="row">
                <input type="checkbox" checked={arr.includes(o)}
                  onChange={(e) => onChange(e.target.checked ? [...arr, o] : arr.filter((x) => x !== o))} />
                {o}
              </label>
            );
          })}
        </span>
      )}
      {q.type === "textarea" && (
        <textarea aria-label={q.label} value={String(value ?? "")} placeholder={q.placeholder}
          onChange={(e) => onChange(e.target.value)} rows={3} />
      )}
      {(q.type === "text" || q.type === "email" || q.type === "date") && (
        <input aria-label={q.label} type={q.type === "text" ? "text" : q.type} value={String(value ?? "")}
          placeholder={q.placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
      {q.type === "number" && (
        <input aria-label={q.label} type="number" step="any" value={value === undefined || value === null ? "" : String(value)}
          placeholder={q.placeholder}
          onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />
      )}
    </div>
  );
}

/** Recursive TRUE / FALSE / NOT EVALUATED trace tree from the rule engine. */
export function TraceView({ trace }: { trace: TraceNode }) {
  return (
    <li>
      <code>{trace.label}</code>{" "}
      <span className={`badge ${trace.status.toLowerCase()}`}>{trace.status.replace("_", " ")}</span>
      {trace.children.length > 0 && (
        <ul className="trace">{trace.children.map((c, i) => <TraceView key={i} trace={c} />)}</ul>
      )}
    </li>
  );
}
