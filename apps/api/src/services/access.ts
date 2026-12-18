import type { Response } from "express";
import type { Form, Store } from "../db/store.js";

/** Load a form and check the user owns it or collaborates on it. Sends 404/403. */
export async function loadAccessibleForm(
  store: Store, formId: string, userId: string, res: Response,
): Promise<Form | null> {
  const form = await store.getForm(formId);
  if (!form) { res.status(404).json({ error: "Form not found" }); return null; }
  if (form.ownerId !== userId && !(await store.isCollaborator(formId, userId))) {
    res.status(403).json({ error: "You do not have access to this form" });
    return null;
  }
  return form;
}

export async function canEdit(store: Store, form: Form, userId: string, res: Response) {
  if (form.ownerId === userId) return true;
  const editors = await store.listCollaborators(form.id);
  if (editors.some(c => c.userId === userId && c.role === "editor")) return true;
  res.status(403).json({error:"Editing requires editor access"});
  return false;
}
