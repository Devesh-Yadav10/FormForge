import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { api, ApiError, type Answers, type FormSchema } from "../api";
import { QuestionInput } from "../components/QuestionInput";

/**
 * Public respondent page. Conditional visibility is decided by the backend
 * simulator endpoint; submission carries an Idempotency-Key generated once
 * per attempt, so double-clicks and network retries cannot duplicate it.
 */
export function PublicFormPage() {
  const { id } = useParams();
  const [schema, setSchema] = useState<FormSchema | null>(null);
  const [versionId, setVersionId] = useState("");
  const [retry, setRetry] = useState(0);
  const [failed,setFailed] = useState(false);
  const [sending, setSending] = useState(false);
  const [version, setVersion] = useState(0);
  const [answers, setAnswers] = useState<Answers>({});
  const [activeKeys, setActiveKeys] = useState<string[] | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  const startedAt = useRef(Date.now());
  const sessionId = useMemo(() => crypto.randomUUID(), []);
  const idempotencyKey = useMemo(() => crypto.randomUUID(), []);

  useEffect(() => {
    void api<{ schema: FormSchema; versionId: string; versionNumber: number }>(`/api/public/forms/${id}`)
      .then((r) => {
        setVersionId(r.versionId);
        setSchema(r.schema);
        setVersion(r.versionNumber);
        void api(`/api/public/forms/${id}/events`, {
          method: "POST", body: JSON.stringify({ type: "FORM_STARTED", sessionId }),
        }).catch(() => undefined);
      })
      .catch(() => setErrors(["This form is not published (or does not exist)."]));
  }, [id, sessionId]);

  // Ask the backend engines which questions are active for current answers.
  useEffect(() => {
    if (!schema) return;
    let cancelled = false;
    const t = setTimeout(() => {
      void api<{ activeKeys: string[] }>(`/api/public/forms/${id}/simulate`, {
        method: "POST", body: JSON.stringify({ versionId, answers }),
      }).then(r => { if (!cancelled) { setActiveKeys(r.activeKeys); setFailed(false); } }).catch(() => { if (!cancelled) setFailed(true); });
    }, 150);
    return () => { cancelled = true; clearTimeout(t); };
  }, [schema, answers, id, versionId, retry]);

  const visible = useMemo(() => {
    if (!schema) return [];
    if (!activeKeys) return [];
    const active = new Set(activeKeys);
    return schema.questions.filter((q) => active.has(q.key));
  }, [schema, activeKeys]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setErrors([]);
    try {
      await api(`/api/public/forms/${id}/submissions`, {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify({ versionId, answers, durationMs: Date.now() - startedAt.current, sessionId }),
      });
      setDone(true);
    } catch (err) {
      if (err instanceof ApiError && Array.isArray(err.body.errors))
        setErrors((err.body.errors as { message: string }[]).map((x) => x.message));
      else setErrors([err instanceof Error ? err.message : "Submission failed"]);
    } finally { setSending(false); }
  };

  if (done) return <main className="center"><section className="card narrow">
    <h1>Thank you!</h1><p>Your response was recorded against version {version}.</p></section></main>;
  if (!schema) return <main className="center"><p>{errors[0] ?? "Loading…"}</p></main>;

  return (
    <main className="center">
      <form className="card narrow" onSubmit={submit}>
        <h1>{schema.title}</h1>
        {schema.description && <p className="muted">{schema.description}</p>}
        {visible.map((q) => (
          <QuestionInput key={q.id} question={q} value={answers[q.key]}
            onChange={(v) => setAnswers({ ...answers, [q.key]: v })} />
        ))}
        {failed && <button type="button" onClick={() => setRetry(retry+1)}>Retry loading questions</button>}
        {errors.length > 0 && <ul className="error">{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>}
        <button className="primary" type="submit" disabled={!activeKeys || sending || failed}>Submit</button>
        <p className="muted small">Form version {version} · safe to retry — submissions are idempotent.</p>
      </form>
    </main>
  );
}
