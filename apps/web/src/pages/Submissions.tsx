import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, type Answers } from "../api";

interface Submission {
  id: string; versionNumber: number; answers: Answers; submittedAt: string;
}

const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? (import.meta.env.DEV ? "http://localhost:4000" : "");

export function SubmissionsPage() {
  const { id } = useParams();
  const [items, setItems] = useState<Submission[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [version,setVersion] = useState("");
  const pageSize = 20;

  useEffect(() => {
    let cancelled = false;
    void api<{ submissions: Submission[]; total: number }>(
      `/api/forms/${id}/submissions?limit=${pageSize}&offset=${page * pageSize}${version ? "&version="+version : ""}`,
    ).then((r) => { if (!cancelled) { setItems(r.submissions); setTotal(r.total); } });
    return () => { cancelled = true; };
  }, [id, page, version]);

  const downloadCsv = async () => {
    const token = localStorage.getItem("dfb_token");
    if (import.meta.env.MODE === "demo") {
      const {demoCsv} = await import("../demo");
      return download(demoCsv(id!));
    }
    const res = await fetch(`${BASE}/api/forms/${id}/submissions/export?format=csv`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    download(await res.blob());
  };
  const download = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "submissions.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const keys = [...new Set(items.flatMap((s) => Object.keys(s.answers)))];
  return (
    <main className="wide">
      <p><Link to={`/forms/${id}/build`}>← Builder</Link></p>
      <h1>Submissions ({total})</h1>
      <div className="row">
        <label>Version <input type="number" min="1" placeholder="All" value={version} onChange={e => {setPage(0); setVersion(/^[1-9][0-9]{0,8}$/.test(e.target.value) ? e.target.value : "");}} /></label>
        <button type="button" onClick={downloadCsv}>Export all CSV</button>
        <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>← Prev</button>
        <span>Page {page + 1}</span>
        <button type="button" disabled={(page + 1) * pageSize >= total} onClick={() => setPage(page + 1)}>Next →</button>
      </div>
      {items.length === 0 ? <p className="muted">No submissions yet. Share the public form link.</p> : (
        <div className="tableWrap">
          <table>
            <thead><tr><th>Submitted</th><th>Version</th>{keys.map((k) => <th key={k}>{k}</th>)}</tr></thead>
            <tbody>
              {items.map((s) => (
                <tr key={s.id}>
                  <td>{new Date(s.submittedAt).toLocaleString()}</td>
                  <td>v{s.versionNumber}</td>
                  {keys.map((k) => (
                    <td key={k}>{Array.isArray(s.answers[k]) ? (s.answers[k] as string[]).join(", ") : String(s.answers[k] ?? "")}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
