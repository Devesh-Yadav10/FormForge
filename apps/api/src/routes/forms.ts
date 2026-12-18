import { Router } from "express";
import { z } from "zod";
import {
  publishErrors, diffVersions, restoreAsDraft, validateGraph, type FormSchema,
} from "@dfb/engine";
import { RevisionConflictError, type Store } from "../db/store.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler, validateBody } from "../middleware/http.js";
import { canEdit, loadAccessibleForm } from "../services/access.js";
import { formSchemaSchema } from "../services/schemas.js";

const blankSchema = (title: string): FormSchema => ({
  title, description: "", questions: [],
  graph: {
    nodes: [
      { id: "start", type: "start", label: "Start", position: { x: 0, y: 120 } },
      { id: "submit", type: "submit", label: "Submit", position: { x: 320, y: 120 } },
    ],
    edges: [{ id: "e_start_submit", source: "start", target: "submit" }],
  },
});

/** Authenticated form management: CRUD, draft/publish, versions, collaboration. */
export function formRoutes(store: Store): Router {
  const router = Router();
  router.use(requireAuth);

  router.get("/", asyncHandler(async (req, res) => {
    const forms = await store.listFormsForUser(req.user!.id);
    res.json({ forms: forms.map(({ draftSchema: _d, ...rest }) => ({
      ...rest, questionCount: _d.questions.length,
    })) });
  }));

  router.post("/", validateBody(z.object({
    title: z.string().min(1).max(200),
    schema: formSchemaSchema.optional(),
  })), asyncHandler(async (req, res) => {
    const schema = (req.body.schema as FormSchema | undefined) ?? blankSchema(req.body.title);
    const form = await store.createForm(req.user!.id, schema);
    res.status(201).json({ form });
  }));

  router.get("/:id", asyncHandler(async (req, res) => {
    const form = await loadAccessibleForm(store, req.params.id, req.user!.id, res);
    if (form) res.json({ form });
  }));

  // Save draft with optimistic locking: the client sends the revision it
  // last saw; a stale revision gets 409 REVISION_CONFLICT, never an overwrite.
  router.put("/:id/draft", validateBody(z.object({
    schema: formSchemaSchema,
    revision: z.number().int().positive(),
  })), asyncHandler(async (req, res) => {
    const form = await loadAccessibleForm(store, req.params.id, req.user!.id, res);
    if (!form) return;
    if (form.ownerId !== req.user!.id && !(await store.listCollaborators(form.id)).some(c => c.userId === req.user!.id && c.role === "editor")) {
        res.status(403).json({ error: "Editing requires editor access" }); return;
      }
    const updated = await store.updateDraft(form.id, req.body.schema, req.body.revision);
    res.json({ form: updated, graphIssues: validateGraph(updated.draftSchema) });
  }));

  router.delete("/:id", asyncHandler(async (req, res) => {
    const form = await loadAccessibleForm(store, req.params.id, req.user!.id, res);
    if (!form) return;
    if (form.ownerId !== req.user!.id) { res.status(403).json({ error: "Only the owner can delete a form" }); return; }
    await store.deleteForm(form.id);
    res.status(204).send();
  }));

  router.post("/:id/validate-graph", validateBody(z.object({ schema: formSchemaSchema.optional() })),
    asyncHandler(async (req, res) => {
      const form = await loadAccessibleForm(store, req.params.id, req.user!.id, res);
      if (!form) return;
      const schema = (req.body.schema as FormSchema | undefined) ?? form.draftSchema;
      res.json({ issues: publishErrors(schema).map(message => ({code:"WORKFLOW",message})) });
    }));

  router.post("/:id/publish", validateBody(z.object({ revision: z.number().int().positive(), note: z.string().max(500).optional() })),
    asyncHandler(async (req, res) => {
      const form = await loadAccessibleForm(store, req.params.id, req.user!.id, res);
      if (!form) return;
      if (form.ownerId !== req.user!.id && !(await store.listCollaborators(form.id)).some(c => c.userId === req.user!.id && c.role === "editor")) {
        res.status(403).json({ error: "Editing requires editor access" }); return;
      }
      if (req.body.revision !== form.revision) throw new RevisionConflictError(form.revision);
      const issues = publishErrors(form.draftSchema);
      if (issues.length) {
        res.status(422).json({ error: issues.join(" | "), issues });
        return;
      }
      const version = await store.publishForm(form, req.user!.id, req.body.note);
      res.status(201).json({ version });
    }));

  router.get("/:id/versions", asyncHandler(async (req, res) => {
    const form = await loadAccessibleForm(store, req.params.id, req.user!.id, res);
    if (!form) return;
    const versions = await store.listVersions(form.id);
    res.json({ versions: versions.map(({ schema: _s, ...rest }) => ({
      ...rest, questionCount: _s.questions.length,
    })) });
  }));

  router.get("/:id/versions/:versionId", asyncHandler(async (req, res) => {
    const form = await loadAccessibleForm(store, req.params.id, req.user!.id, res);
    if (!form) return;
    const version = await store.getVersion(form.id, req.params.versionId);
    if (!version) { res.status(404).json({ error: "Version not found" }); return; }
    res.json({ version });
  }));

  router.get("/:id/versions/:fromId/diff/:toId", asyncHandler(async (req, res) => {
    const form = await loadAccessibleForm(store, req.params.id, req.user!.id, res);
    if (!form) return;
    const from = await store.getVersion(form.id, req.params.fromId);
    const to = await store.getVersion(form.id, req.params.toId);
    if (!from || !to) { res.status(404).json({ error: "Version not found" }); return; }
    res.json({ diff: diffVersions(from, to) });
  }));

  // Restore = copy the immutable snapshot back into the draft (new revision).
  router.post("/:id/versions/:versionId/restore",
    validateBody(z.object({ revision: z.number().int().positive() })),
    asyncHandler(async (req, res) => {
      const form = await loadAccessibleForm(store, req.params.id, req.user!.id, res);
      if (!form) return;
      const version = await store.getVersion(form.id, req.params.versionId);
      if (!version) { res.status(404).json({ error: "Version not found" }); return; }
      if (form.ownerId !== req.user!.id && !(await store.listCollaborators(form.id)).some(c => c.userId === req.user!.id && c.role === "editor")) {
        res.status(403).json({ error: "Editing requires editor access" }); return;
      }
      const updated = await store.updateDraft(form.id, restoreAsDraft(version), req.body.revision);
      res.json({ form: updated });
    }));

  router.get("/:id/collaborators", asyncHandler(async (req, res) => {
    const form = await loadAccessibleForm(store, req.params.id, req.user!.id, res);
    if (!form) return;
    res.json({ collaborators: await store.listCollaborators(form.id) });
  }));

  router.post("/:id/collaborators", validateBody(z.object({
    email: z.string().email(),
    role: z.enum(["editor", "viewer"]).default("editor"),
  })), asyncHandler(async (req, res) => {
    const form = await loadAccessibleForm(store, req.params.id, req.user!.id, res);
    if (!form) return;
    if (form.ownerId !== req.user!.id) { res.status(403).json({ error: "Only owners can invite collaborators" }); return; }
    const invitee = await store.getUserByEmail(req.body.email);
    if (!invitee) { res.status(404).json({ error: "No account with that email" }); return; }
    await store.addCollaborator(form.id, invitee.id, req.body.role);
    res.status(201).json({ collaborators: await store.listCollaborators(form.id) });
  }));

  // Presence: clients heartbeat every ~10s while editing; list shows who is online.
  router.post("/:id/presence", asyncHandler(async (req, res) => {
    const form = await loadAccessibleForm(store, req.params.id, req.user!.id, res);
    if (!form) return;
    await store.heartbeat(form.id, req.user!.id);
    res.json({ presence: await store.listPresence(form.id) });
  }));

  router.get("/:id/presence", asyncHandler(async (req, res) => {
    const form = await loadAccessibleForm(store, req.params.id, req.user!.id, res);
    if (!form) return;
    res.json({ presence: await store.listPresence(form.id) });
  }));

  return router;
}
