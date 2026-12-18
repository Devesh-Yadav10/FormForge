import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";

interface Analytics {
  totalSubmissions: number;
  totalStarted: number;
  completionRate: number | null;
  averageCompletionMs: number | null;
  dropOff: { key: string; label: string; viewed: number; answered: number; dropOffRate: number | null }[];
  topAnswers: { key: string; label: string; counts: { value: string; count: number }[] }[];
  submissionsByDay: { day: string; count: number }[];
  branchUsage: { nodeId: string; label: string; expression: string; yes: number; no: number; notEvaluated: number }[];
}

const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);

export function AnalyticsPage() {
  const { id } = useParams();
  const [a, setA] = useState<Analytics | null>(null);
  useEffect(() => {
    void api<{ analytics: Analytics }>(`/api/forms/${id}/analytics`).then((r) => setA(r.analytics));
  }, [id]);
  if (!a) return <main><p>Loading…</p></main>;
  const maxDay = Math.max(1, ...a.submissionsByDay.map((d) => d.count));

  return (
    <main>
      <p><Link to={`/forms/${id}/build`}>← Builder</Link></p>
      <h1>Analytics</h1>
      <div className="grid">
        <section className="card"><h2>{a.totalSubmissions}</h2><p className="muted">Submissions</p></section>
        <section className="card"><h2>{a.totalStarted}</h2><p className="muted">Form starts (events)</p></section>
        <section className="card"><h2>{pct(a.completionRate)}</h2><p className="muted">Completion rate</p></section>
        <section className="card">
          <h2>{a.averageCompletionMs === null ? "—" : `${(a.averageCompletionMs / 1000).toFixed(1)}s`}</h2>
          <p className="muted">Average completion time</p>
        </section>
      </div>

      <section className="card">
        <h2>Submissions by day</h2>
        {a.submissionsByDay.map((d) => (
          <div key={d.day} className="row">
            <code>{d.day}</code>
            <div className="bar" style={{ width: `${(d.count / maxDay) * 240}px` }} />
            <span>{d.count}</span>
          </div>
        ))}
        {a.submissionsByDay.length === 0 && <p className="muted">No submissions yet.</p>}
      </section>

      <section className="card">
        <h2>Conditional branch usage</h2>
        <table>
          <thead><tr><th>Condition</th><th>Rule</th><th>YES</th><th>NO</th><th>Not evaluated</th></tr></thead>
          <tbody>
            {a.branchUsage.map((b) => (
              <tr key={b.nodeId}><td>{b.label}</td><td><code>{b.expression}</code></td>
                <td>{b.yes}</td><td>{b.no}</td><td>{b.notEvaluated}</td></tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2>Drop-off per question</h2>
        <table>
          <thead><tr><th>Question</th><th>Viewed</th><th>Answered</th><th>Drop-off</th></tr></thead>
          <tbody>
            {a.dropOff.map((d) => (
              <tr key={d.key}><td>{d.label} <code className="key">{d.key}</code></td>
                <td>{d.viewed}</td><td>{d.answered}</td><td>{pct(d.dropOffRate)}</td></tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2>Most selected answers</h2>
        {a.topAnswers.map((t) => (
          <p key={t.key}><strong>{t.label}:</strong>{" "}
            {t.counts.length ? t.counts.map((c) => `${c.value} (${c.count})`).join(" · ") : "no answers yet"}</p>
        ))}
      </section>
    </main>
  );
}
