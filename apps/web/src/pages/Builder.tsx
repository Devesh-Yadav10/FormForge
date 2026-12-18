import { useCallback, useEffect, useState, useRef } from "react";
import { Link, useParams, useNavigate, useBlocker, useLocation } from "react-router-dom";
import { FormDialog, DeleteFormDialog } from "../components/FormDialog";
import { api, getUser, ApiError, type Form, type Question } from "../api";

import { updateQuestions } from "../workflow";

const TYPES: Question["type"][] = [
  "text", "textarea", "email", "number", "radio", "single_choice", "multi_choice", "boolean", "date",
];

interface Presence { userId: string; name: string; email: string; lastSeen: string }
interface Collaborator { userId: string; email: string; name: string; role: string }

export function BuilderPage() {
  const { id } = useParams();
  const creating = id === "new";
  const navigate = useNavigate();
  const location = useLocation();
  const [deleting, setDeleting] = useState(false);
  const [loadError,setLoadError] = useState("");
  const [dirty, setDirty] = useState(false);
  const allowExit = useRef(false);
  const [form, setForm] = useState<Form | null>(() => {
    if (!creating) return null;
    const title = location.state?.title || "Untitled form";
    return {
      title, id: "new", ownerId: getUser()!.id, status:"draft", revision:0,
      createdAt:"", updatedAt:"", currentVersionId:null,
      draftSchema:{title, questions:[], graph:{
        nodes:[{id:"start",type:"start",label:"Start"},{id:"submit",type:"submit",label:"Submit"}],
        edges:[{id:"to_submit", source:"start",target:"submit"}],
      }}
    };
  });
  const owner = form?.ownerId === getUser()?.id;
  const [busy, setBusy] = useState(false);
  const [exitError, setExitError] = useState("");
  const [message, setMessage] = useState<string>(location.state?.message || "");
  const blocker = useBlocker(({nextLocation}) => !allowExit.current && !!form &&
    (busy || creating || dirty || (owner && form.status === "draft" && !nextLocation.pathname.startsWith("/forms/" + id + "/"))));
  const leaving = blocker.state === "blocked";
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy && !deleting && !leaving && !document.querySelector("dialog[open]")) navigate("/");
    }
    function unload(e: BeforeUnloadEvent) {
      if (!allowExit.current && (creating || dirty || busy)) { e.preventDefault(); e.returnValue = ""; }
    }
    window.addEventListener("keydown", escape);
    window.addEventListener("beforeunload", unload);
    return () => {
      window.removeEventListener("keydown", escape);
      window.removeEventListener("beforeunload", unload);
    };
  }, [busy, creating, deleting, dirty, leaving, navigate]);
  const [presence, setPresence] = useState<Presence[]>([]);
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");

  const load = useCallback(async () => {
    if (id === "new") return;
    const r = await api<{ form: Form }>(`/api/forms/${id}`);
    setForm(r.form);
    const c = await api<{ collaborators: Collaborator[] }>(`/api/forms/${id}/collaborators`);
    setCollaborators(c.collaborators);
  }, [id]);
  useEffect(() => { void load().catch(err => setLoadError(err.message)); }, [load]);

  // Presence heartbeat: tell the API we are editing, see who else is here.
  useEffect(() => {
    if (id === "new") return;
    const beat = () => api<{ presence: Presence[] }>(`/api/forms/${id}/presence`, { method: "POST" })
      .then((r) => setPresence(r.presence)).catch(() => undefined);
    void beat();
    const t = setInterval(beat, 10_000);
    return () => clearInterval(t);
  }, [id]);

  if (!form && loadError) return <main><Link to="/">All forms</Link><p className="error">{loadError}</p></main>;
  if (!form) return <main><p>Loading…</p></main>;
  const schema = form.draftSchema;
  const setSchema = (next: Form["draftSchema"]) => { setDirty(true); setForm({ ...form, draftSchema: next, title: next.title }); };
  const patchQuestion = (qid: string, patch: Partial<Question>) =>
    setSchema({ ...schema, questions: schema.questions.map((q) => (q.id === qid ? { ...q, ...patch } : q)) });

  const addQuestion = (type: Question["type"] = "text", at = schema.questions.length) => {
    let n = schema.questions.length + 1;
    while (schema.questions.some(q => q.key === "question_" + n)) n++;
    const q: Question = {
      id: `q_${Date.now()}`, key: `question_${n}`, label: `Question ${n}`, type,
    };
    const qs = [...schema.questions];
    qs.splice(at, 0, q);
    setSchema(updateQuestions(schema, qs));
  };

  const move = (from: number, to: number) => {
    const qs = [...schema.questions];
    qs.splice(to, 0, ...qs.splice(from, 1));
    setSchema(updateQuestions(schema, qs));
  };
  const drop = (event: React.DragEvent, index: number) => {
    event.preventDefault();
    const type = event.dataTransfer.getData("application/question-type") as Question["type"];
    const source = event.dataTransfer.getData("application/question-index");
    if (TYPES.includes(type)) addQuestion(type, index);
    else if (source && schema.questions[Number(source)]) move(Number(source), index);
  };

  const save = async (publish = false, exit = false, section = "build") => {
    if (exit && !creating && !dirty && blocker.state === "blocked") {
      blocker.proceed();
      return;
    }
    let saved: Form | undefined;
    let notice = "";
    setBusy(true);
    setMessage("");
    try {
      const draft = {...schema, graph: {...schema.graph, nodes: schema.graph.nodes.map(n =>
        n.type === "question" ? {...n, label: schema.questions.find(q => q.id === n.questionId)?.label ?? n.label} : n)}};
      if (!draft.title.trim()) throw new Error("Enter a form title before saving.");
      if (creating) {
        const r = await api<{form: Form}>("/api/forms", {
          method:"POST", body:JSON.stringify({title: draft.title, schema:draft}),
        });
        saved = r.form;
      } else {
        const r = await api<{form:Form; graphIssues:{message:string}[]}>(`/api/forms/${id}/draft`, {
          method:"PUT", body:JSON.stringify({schema:draft, revision:form.revision}),
        });
        saved = r.form;
        notice = r.graphIssues.map(i => i.message).join(" | ");
      }
      setDirty(false);
      setForm(saved);
      if (exit && blocker.state === "blocked") {
        blocker.proceed();
        return;
      }
      notice = `Saved revision ${saved.revision}. ` + notice;
      if (publish) {
        const result = await api<{version:{versionNumber:number}}>(
          `/api/forms/${saved.id}/publish`, {method:"POST", body:JSON.stringify({revision:saved.revision})});
        notice = `Published version ${result.version.versionNumber}. ` + (import.meta.env.MODE === "demo" ? "Preview it in this browser." : "Public link: /f/" + saved.id);
        setForm({...saved,status:"published"});
      }
    } catch (err) {
      notice = err instanceof ApiError && err.status === 409 ? "This draft changed. Reload before saving again." :
        err instanceof Error ? err.message : "Save failed";
    } finally {
      if (exit && !saved) setExitError(notice);
      setBusy(false);
      setMessage(notice);
      if (creating && saved && !exit) {
        allowExit.current = true;
        navigate(`/forms/${saved.id}/${section}`, { replace:true, state:{message:notice} });
      }
    }
  };
  const discard = () => {
    allowExit.current = true;
    if (blocker.state === "blocked" && !blocker.location.pathname.startsWith("/forms/" + id + "/")) blocker.proceed();
    else navigate("/", {replace:true});
  };
  const deleteOnExit = owner && form.status === "draft" && leaving &&
    !blocker.location.pathname.startsWith("/forms/" + id + "/");
  const askDelete = () => creating ? discard() : setDeleting(true);

  return (
    <main>
      <p><Link to="/">← All forms</Link></p>
      {deleting ? <DeleteFormDialog form={form} cancel={() => setDeleting(false)} deleted={discard} /> :
        leaving && <FormDialog title="Leave the builder?" busy={busy}
          close={() => {blocker.reset(); setExitError("");}}>
          <p>{creating ? "This form has not been saved yet." : deleteOnExit ?
            "Keep this form as a draft or delete it permanently." : "Save your edits or leave without applying them. The published version stays unchanged."}</p>
          {exitError && <p className="error" role="alert">{exitError}</p>}
          <div className="row">
            <button className="primary" disabled={busy} onClick={() => save(false,true)}>Save as draft</button>
            <button className="danger" disabled={busy} onClick={() => {
              if (deleteOnExit || creating) askDelete();
              else blocker.proceed();
            }}>{deleteOnExit || creating ? "Delete form" : "Discard changes"}</button>
          </div>
        </FormDialog>}
      <div className="row spread"><h1>Form builder</h1>
        {owner && <button className="danger" disabled={busy} onClick={() => creating ? navigate("/") : askDelete()}>Delete form</button>}
      </div>
      <p className="muted">
        Status: <span className={`badge ${form.status}`}>{form.status}</span> ·
        {creating ? "Not saved" : "Revision " + form.revision} ·
        Editing now: {presence.length ? presence.map((p) => p.name).join(", ") : "just you"}
      </p>
      {creating ? <div className="row">
        <button disabled={busy} onClick={() => save(false,false,"graph")}>Save and open workflow</button>
        <button disabled={busy} onClick={() => save(false,false,"simulate")}>Save and simulate</button>
      </div> : <nav className="row wrap">
        <Link to={`/forms/${id}/graph`}>Workflow graph</Link>
        <Link to={`/forms/${id}/simulate`}>Simulator</Link>
        <Link to={`/forms/${id}/versions`}>Versions</Link>
        <Link to={`/forms/${id}/submissions`}>Submissions</Link>
        <Link to={`/forms/${id}/analytics`}>Analytics</Link>
      </nav>}

      <fieldset disabled={busy}>
      <section className="card">
        <label className="field"><span>Title</span>
          <input maxLength={200} value={schema.title} onChange={(e) => setSchema({ ...schema, title: e.target.value })} /></label>
        <label className="field"><span>Description</span>
          <textarea value={schema.description ?? ""} rows={2}
            onChange={(e) => setSchema({ ...schema, description: e.target.value })} /></label>
      </section>

      <div className="row wrap" onDragOver={e => e.preventDefault()} onDrop={e => drop(e,0)}>
        <strong>Click to add or drag onto a question</strong>
        {TYPES.map(t => <button key={t} type="button" draggable onDragStart={e => e.dataTransfer.setData("application/question-type", t)}
          onClick={() => addQuestion(t)}>{t === "radio" ? "Multiple choice" : t === "single_choice" ? "Dropdown" : t === "multi_choice" ? "Checkboxes" : t}</button>)}
      </div>
      {schema.questions.map((q, i) => (
        <section key={q.id} className="card" onDragOver={e => e.preventDefault()} onDrop={e => drop(e,i)}>
          <div className="row spread">
            <strong draggable style={{cursor:"grab"}} onDragStart={e => e.dataTransfer.setData("application/question-index",String(i))}>Drag #{i + 1} <code className="key">{q.key}</code></strong>
            <span className="row">
              <button type="button" disabled={i === 0} onClick={() => move(i,i-1)}>Up</button>
              <button type="button" disabled={i === schema.questions.length-1} onClick={() => move(i,i+1)}>Down</button>
              <button type="button" onClick={() => setSchema(updateQuestions(schema, schema.questions.filter(x => x.id !== q.id)))}>Delete</button>
            </span>
          </div>
          <div className="grid2">
            <label className="field"><span>Label</span>
              <input value={q.label} onChange={(e) => patchQuestion(q.id, { label: e.target.value })} /></label>
            <label className="field"><span>Key (used in rules)</span>
              <input value={q.key} onChange={(e) => patchQuestion(q.id, { key: e.target.value })} /></label>
            <label className="field"><span>Type</span>
              <select value={q.type} onChange={(e) => patchQuestion(q.id, { type: e.target.value as Question["type"], validation: undefined })}>
                {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select></label>
            <label className="row"><input type="checkbox" checked={!!q.required}
              onChange={(e) => patchQuestion(q.id, { required: e.target.checked })} /> Required</label>
          </div>
          {(q.type === "radio" || q.type === "single_choice" || q.type === "multi_choice") && (
            <label className="field"><span>Options (comma separated)</span>
              <input defaultValue={(q.options ?? []).join(", ")}
                onChange={(e) => patchQuestion(q.id, { options: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} /></label>
          )}
          <label className="field"><span>Visible when (rule expression, optional)</span>
            <input placeholder='e.g. years_experience > 3' value={q.visibleWhen ?? ""}
              onChange={(e) => patchQuestion(q.id, { visibleWhen: e.target.value || undefined })} /></label>
          <div className="grid2">
            <label className="field"><span>Min length / min value</span>
              <input type="number" value={q.validation?.minLength ?? q.validation?.min ?? ""}
                onChange={(e) => patchQuestion(q.id, { validation: { ...q.validation,
                  ...(q.type === "number" ? { min: e.target.value === "" ? undefined : Number(e.target.value) } : { minLength: e.target.value === "" ? undefined : Number(e.target.value) }) } })} /></label>
            <label className="field"><span>Max length / max value</span>
              <input type="number" value={q.validation?.maxLength ?? q.validation?.max ?? ""}
                onChange={(e) => patchQuestion(q.id, { validation: { ...q.validation,
                  ...(q.type === "number" ? { max: e.target.value === "" ? undefined : Number(e.target.value) } : { maxLength: e.target.value === "" ? undefined : Number(e.target.value) }) } })} /></label>
          </div>
          {["text","textarea","email"].includes(q.type) && <label className="field"><span>Regex pattern (RE2, optional)</span>
            <input value={q.validation?.pattern ?? ""} onChange={e => patchQuestion(q.id, {validation: {...q.validation, pattern: e.target.value || undefined}})} /></label>}
          <label className="field"><span>Custom validation rule (optional)</span>
            <input placeholder="e.g. age >= 18" value={q.validation?.customRule ?? ""}
              onChange={(e) => patchQuestion(q.id, { validation: { ...q.validation, customRule: e.target.value || undefined } })} /></label>
        </section>
      ))}

      <div className="row">
        <button type="button" onClick={() => addQuestion()}>+ Add question</button>
        <button type="button" className="primary" onClick={() => save()}>Save draft</button>
        <button type="button" onClick={() => save(true)}>Publish version</button>
      </div>
      </fieldset>
      {form.status === "published" && <Link to={`/f/${id}`}>Open published form</Link>}
      {message && <p className="notice">{message}</p>}

      {!creating && import.meta.env.MODE !== "demo" && <section className="card">
        <h2>Collaborators</h2>
        <ul>{collaborators.map((c) => <li key={c.userId}>{c.name} ({c.email}) — {c.role}</li>)}</ul>
        {collaborators.length === 0 && <p className="muted">No collaborators yet.</p>}
        {owner && <form className="row" onSubmit={async (e) => {
          e.preventDefault();
          try {
            const r = await api<{ collaborators: Collaborator[] }>(`/api/forms/${id}/collaborators`, {
              method: "POST", body: JSON.stringify({ email: inviteEmail, role: "editor" }),
            });
            setCollaborators(r.collaborators);
            setInviteEmail("");
          } catch (err) { setMessage(err instanceof Error ? err.message : "Invite failed"); }
        }}>
          <input type="email" placeholder="teammate@example.com" value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)} required />
          <button type="submit">Invite editor</button>
        </form>}
      </section>}
    </main>
  );
}
