import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, type Form } from "../api";

interface VersionMeta {
  id: string; versionNumber: number; publishedAt: string; note?: string; questionCount: number;
}
interface Diff {
  summary: string;
  addedQuestions: { key: string; label: string }[];
  removedQuestions: { key: string; label: string }[];
  changedQuestions: { key: string; changes: { field: string; from: unknown; to: unknown }[] }[];
  ruleChanges: { key: string; from?: string; to?: string }[];
  graphChanged: boolean;
}

/** Immutable version history with structural diff and restore-to-draft. */
export function VersionsPage() {
  const { id } = useParams();
  const [form, setForm] = useState<Form | null>(null);
  const [versions, setVersions] = useState<VersionMeta[]>([]);
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [diff, setDiff] = useState<Diff | null>(null);
  const [message, setMessage] = useState("");

  const load = async () => {
    const f = await api<{ form: Form }>(`/api/forms/${id}`);
    setForm(f.form);
    const v = await api<{ versions: VersionMeta[] }>(`/api/forms/${id}/versions`);
    setVersions(v.versions);
    if (v.versions.length >= 2) {
      setFromId(v.versions[v.versions.length - 2].id);
      setToId(v.versions[v.versions.length - 1].id);
    }
  };
  useEffect(() => { void load(); }, [id]);

  const compare = async () => {
    const r = await api<{ diff: Diff }>(`/api/forms/${id}/versions/${fromId}/diff/${toId}`);
    setDiff(r.diff);
  };

  const restore = async (versionId: string, n: number) => {
    if (!form) return;
    try {
      const r = await api<{ form: Form }>(`/api/forms/${id}/versions/${versionId}/restore`, {
        method: "POST", body: JSON.stringify({ revision: form.revision }),
      });
      setForm(r.form);
      setMessage(`Version ${n} restored as the current draft (revision ${r.form.revision}). Publish to make it live.`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Restore failed");
    }
  };

  return (
    <main>
      <p><Link to={`/forms/${id}/build`}>← Builder</Link></p>
      <h1>Version history — {form?.title}</h1>
      <p className="muted">Published versions are immutable. Submissions stay attached to the
        version they were made against, forever.</p>
      {message && <p className="notice">{message}</p>}
      <table>
        <thead><tr><th>Version</th><th>Published</th><th>Questions</th><th>Note</th><th /></tr></thead>
        <tbody>
          {versions.map((v) => (
            <tr key={v.id}>
              <td>v{v.versionNumber}{form?.currentVersionId === v.id ? " (live)" : ""}</td>
              <td>{new Date(v.publishedAt).toLocaleString()}</td>
              <td>{v.questionCount}</td>
              <td>{v.note ?? ""}</td>
              <td><button type="button" onClick={() => restore(v.id, v.versionNumber)}>Restore as draft</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {versions.length === 0 && <p className="muted">Nothing published yet — publish from the builder.</p>}

      {versions.length >= 2 && (
        <section className="card">
          <h2>Compare versions</h2>
          <div className="row">
            <select value={fromId} onChange={(e) => setFromId(e.target.value)}>
              {versions.map((v) => <option key={v.id} value={v.id}>v{v.versionNumber}</option>)}
            </select>
            <span>→</span>
            <select value={toId} onChange={(e) => setToId(e.target.value)}>
              {versions.map((v) => <option key={v.id} value={v.id}>v{v.versionNumber}</option>)}
            </select>
            <button type="button" className="primary" onClick={compare}>Diff</button>
          </div>
          {diff && (
            <div>
              <p><strong>{diff.summary}</strong></p>
              <ul>
                {diff.addedQuestions.map((q) => <li key={q.key}>➕ Added <code>{q.key}</code> ({q.label})</li>)}
                {diff.removedQuestions.map((q) => <li key={q.key}>➖ Removed <code>{q.key}</code> ({q.label})</li>)}
                {diff.changedQuestions.map((c) => (
                  <li key={c.key}>✏️ <code>{c.key}</code>: {c.changes.map((ch) =>
                    `${ch.field}: ${JSON.stringify(ch.from)} → ${JSON.stringify(ch.to)}`).join("; ")}</li>
                ))}
                {diff.ruleChanges.map((r) => (
                  <li key={r.key}>🔀 Rule on <code>{r.key}</code>: {r.from ?? "(none)"} → {r.to ?? "(none)"}</li>
                ))}
                {diff.graphChanged && <li>🕸 Workflow graph changed</li>}
              </ul>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
