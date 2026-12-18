import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, type Form } from "../api";

export function FormDialog({title, children, close, busy}: {
  title: string; children: ReactNode; close: () => void; busy: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return <dialog ref={ref} aria-labelledby="form-dialog-title"
    onCancel={e => { e.preventDefault(); if (!busy) close(); }}>
    <div className="row spread">
      <h2 id="form-dialog-title">{title}</h2>
      <button type="button" disabled={busy} aria-label="Close" onClick={close}>&times;</button>
    </div>
    {children}
  </dialog>;
}

export function DeleteFormDialog({form, cancel, deleted}: {
  form: Form; cancel: () => void; deleted: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function remove() {
    setBusy(true);
    try {
      await api("/api/forms/" + form.id, { method: "DELETE" });
      deleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete this form.");
      setBusy(false);
    }
  }
  return <FormDialog title="Delete form?" close={cancel} busy={busy}>
    <p>This permanently deletes <strong>{form.title}</strong>, including all published versions and responses. This cannot be undone.</p>
    {error && <p role="alert" className="error">{error}</p>}
    <div className="row">
      <button disabled={busy} onClick={cancel}>Cancel</button>
      <button className="danger" disabled={busy} onClick={remove}>{busy ? "Deleting..." : "Delete permanently"}</button>
    </div>
  </FormDialog>;
}
