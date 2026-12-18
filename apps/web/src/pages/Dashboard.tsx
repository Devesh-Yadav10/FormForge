import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { DeleteFormDialog } from "../components/FormDialog";
import { api, getUser, type Form } from "../api";

export function DashboardPage() {
  const navigate = useNavigate();
  const [forms, setForms] = useState<Form[]>([]);
  const [loading,setLoading] = useState(true);
  const [deleting, setDeleting] = useState<Form | null>(null);
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");

  const load = () => api<{ forms: Form[] }>("/api/forms")
    .then((r) => setForms(r.forms))
    .catch((e: Error) => setError(e.message))
    .finally(() => setLoading(false));
  useEffect(() => { void load(); }, []);

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim()) navigate("/forms/new/build", {state: {title: title.trim()}});
  };

  return (
    <main>
      <h1>Your forms</h1>
      {import.meta.env.MODE === "demo" && forms.some(f => f.id === "sample") &&
        <section className="card">
          <h2>Try a branching form</h2>
          <p>Open the job application simulator and change the work experience answer. Follow the trace to see why each question appears.</p>
          <div className="row"><Link className="button" to="/forms/sample/simulate">Try simulator</Link>
          <Link to="/forms/sample/graph">Explore workflow</Link></div>
        </section>}
      {deleting && <DeleteFormDialog form={deleting} cancel={() => setDeleting(null)} deleted={() => {
        setForms(prev => prev.filter(f => f.id !== deleting.id));
        setDeleting(null);
      }} />}
      {loading ? <p>Loading forms...</p> : <p>{forms.length} {forms.length === 1 ? "form" : "forms"} | {forms.filter(f => f.status === "published").length} published | {forms.reduce((n,f) => n + (f.questionCount ?? 0),0)} questions</p>}
      {error && <p className="error">{error}</p>}
      <form className="row card" onSubmit={create}>
        <input placeholder="New form title…" maxLength={200} value={title}
          onChange={(e) => setTitle(e.target.value)} required />
        <button className="primary" type="submit">Create form</button>
        <Link className="button" to="/rules">Rules playground</Link>
      </form>
      <div className="grid">
        {forms.map((f) => (
          <article key={f.id} className="card">
            <div className="row spread">
              <h2>{f.title}</h2>
              {f.ownerId === getUser()?.id && <button className="danger" type="button"
                onClick={() => setDeleting(f)}>Delete form</button>}
            </div>
            <p className="muted">
              <span className={`badge ${f.status}`}>{f.status}</span>{" "}
              {f.questionCount ?? 0} {f.questionCount === 1 ? "question" : "questions"} · revision {f.revision}
            </p>
            <nav className="row wrap">
              <Link to={`/forms/${f.id}/build`}>Builder</Link>
              <Link to={`/forms/${f.id}/graph`}>Workflow graph</Link>
              <Link to={`/forms/${f.id}/simulate`}>Simulator</Link>
              <Link to={`/forms/${f.id}/versions`}>Versions</Link>
              <Link to={`/forms/${f.id}/submissions`}>Submissions</Link>
              <Link to={`/forms/${f.id}/analytics`}>Analytics</Link>
              {f.status === "published" && <Link to={`/f/${f.id}`}>Public form ↗</Link>}
            </nav>
          </article>
        ))}
        {!loading && !error && forms.length === 0 && <p className="muted">No forms yet — create one above.</p>}
      </div>
    </main>
  );
}
