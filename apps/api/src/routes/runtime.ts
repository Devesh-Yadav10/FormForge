import { Router } from "express";
import { z } from "zod";
import {
  evaluate, evaluateActiveQuestions, parseExpression, typeCheck,
  validateAnswers, ParseError, type FieldType, type FormSchema,
} from "@dfb/engine";
import type { Store } from "../db/store.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler, idempotencyKey, strictLimiter, validateBody } from "../middleware/http.js";
import { loadAccessibleForm } from "../services/access.js";
import { computeAnalytics } from "../services/analytics.js";
import { answersSchema } from "../services/schemas.js";

const fieldTypesOf = (schema: FormSchema): Record<string, FieldType> =>
  Object.fromEntries(schema.questions.map((q) => [
    q.key,
    q.type === "number" ? "number" : q.type === "boolean" ? "boolean" : "string",
  ]));

/** Public form runtime + owner views (submissions, simulator, analytics). */
export function runtimeRoutes(store: Store): Router {
  const router = Router();

  /* ------------------------------ public runtime ----------------------------- */

  router.get("/public/forms/:id", asyncHandler(async (req, res) => {
    const form = await store.getForm(req.params.id);
    const version = form ? await store.getCurrentVersion(form) : null;
    if (!form || !version) { res.status(404).json({ error: "Published form not found" }); return; }
    res.json({ formId: form.id, versionId: version.id, versionNumber: version.versionNumber, schema: version.schema });
  }));

  // Idempotent submission: send an Idempotency-Key header; a retry after a
  // timeout returns the original submission (200, replayed:true), not a copy.
  router.post("/public/forms/:id/submissions", strictLimiter, idempotencyKey,
    validateBody(z.object({
      versionId: z.string().min(1), answers: answersSchema,
      durationMs: z.number().int().nonnegative().max(2147483647).optional(),
      sessionId: z.string().max(100).optional(),
    })),
    asyncHandler(async (req, res) => {
      const form = await store.getForm(req.params.id);
      const version = form ? await store.getVersion(form.id, req.body.versionId) : null;
      if (!form || !version) { res.status(404).json({ error: "Published form not found" }); return; }

      const active = evaluateActiveQuestions(version.schema, req.body.answers);
      const validation = validateAnswers(version.schema, req.body.answers, active.activeQuestionIds);
      if (!validation.valid) {
        res.status(422).json({ error: "Submission failed validation", errors: validation.errors });
        return;
      }
      // Only persist answers to questions that were actually active.
      const activeKeys = new Set(active.activeKeys);
      const answers = Object.fromEntries(
        Object.entries(req.body.answers).filter(([k]) => activeKeys.has(k)),
      ) as typeof req.body.answers;
      const { submission, replayed } = await store.createSubmissionIdempotent(
        form.id, version, answers, req.body.durationMs ?? null, req.idempotencyKey ?? null,
      );
      if (!replayed)
        await store.recordEvent({
          formId: form.id, versionId: version.id, type: "FORM_SUBMITTED",
          questionKey: null, sessionId: req.body.sessionId ?? null, metadata: {},
        }).catch(() => console.warn("Submission saved, analytics event failed"));
      res.status(replayed ? 200 : 201).json({ submission, replayed });
    }));

  // Public visibility check: the respondent UI asks the backend engines which
  // questions are active, instead of duplicating conditional logic client-side.
  router.post("/public/forms/:id/simulate",
    validateBody(z.object({ versionId: z.string().min(1), answers: answersSchema })),
    asyncHandler(async (req, res) => {
      const form = await store.getForm(req.params.id);
      const version = form ? await store.getVersion(form.id, req.body.versionId) : null;
      if (!form || !version) { res.status(404).json({ error: "Published form not found" }); return; }
      const active = evaluateActiveQuestions(version.schema, req.body.answers);
      const validation = validateAnswers(version.schema, req.body.answers, active.activeQuestionIds);
      res.json({ activeKeys: active.activeKeys, hidden: active.hidden, validation });
    }));

  router.post("/public/forms/:id/events", strictLimiter,
    validateBody(z.object({
      type: z.enum(["FORM_STARTED", "QUESTION_VIEWED", "ANSWER_UPDATED", "QUESTION_SKIPPED"]),
      questionKey: z.string().max(100).optional(),
      sessionId: z.string().max(100).optional(),
    })),
    asyncHandler(async (req, res) => {
      const form = await store.getForm(req.params.id);
      const version = form ? await store.getCurrentVersion(form) : null;
      if (!form || !version) { res.status(404).json({ error: "Published form not found" }); return; }
      await store.recordEvent({
        formId: form.id, versionId: version.id, type: req.body.type,
        questionKey: req.body.questionKey ?? null,
        sessionId: req.body.sessionId ?? null, metadata: {},
      });
      res.status(202).json({ ok: true });
    }));

  /* ------------------------------- owner views ------------------------------- */

  router.get("/forms/:id/submissions", requireAuth, asyncHandler(async (req, res) => {
    const form = await loadAccessibleForm(store, req.params.id, req.user!.id, res);
    if (!form) return;
    const {limit, offset, version} = z.object({
      limit: z.coerce.number().int().min(1).max(200).default(50),
      offset: z.coerce.number().int().min(0).max(2147483647).default(0),
      version: z.coerce.number().int().positive().max(2147483647).optional(),
    }).parse(req.query);
    const { items, total } = await store.listSubmissions(form.id, limit, offset, version);
    res.json({ submissions: items, total, limit, offset });
  }));

  router.get("/forms/:id/submissions/export", requireAuth, asyncHandler(async (req, res) => {
    const form = await loadAccessibleForm(store, req.params.id, req.user!.id, res);
    if (!form) return;
    const { items } = await store.listSubmissions(form.id, 10_000, 0);
    if (req.query.format === "csv") {
      const keys = [...new Set(items.flatMap(s => Object.keys(s.answers)))];
      const esc = (v: unknown) => `"${String(v ?? "").replace(/^[\s]*[=+@-]/, m => "'" + m).replaceAll('"', '""')}"`;
      const lines = [
        ["submission_id", "version", "submitted_at", ...keys].join(","),
        ...items.map((s) => [s.id, s.versionNumber, s.submittedAt,
          ...keys.map((k) => esc(Array.isArray(s.answers[k]) ? (s.answers[k] as string[]).join("; ") : s.answers[k]))].join(",")),
      ];
      res.setHeader("Content-Type", "text/csv");
      res.setHeader("Content-Disposition", `attachment; filename="${form.id}-submissions.csv"`);
      res.send(lines.join("\n"));
      return;
    }
    res.json({ submissions: items });
  }));

  // Execution simulator: run sample answers through the real backend engines
  // (graph walk + rule evaluation + validation) without creating a submission.
  router.post("/forms/:id/simulate", requireAuth,
    validateBody(z.object({ answers: answersSchema })),
    asyncHandler(async (req, res) => {
      const form = await loadAccessibleForm(store, req.params.id, req.user!.id, res);
      if (!form) return;
      const schema = form.draftSchema;
      const active = evaluateActiveQuestions(schema, req.body.answers);
      const validation = validateAnswers(schema, req.body.answers, active.activeQuestionIds);
      const ruleTraces = schema.questions
        .filter((q) => q.visibleWhen)
        .map((q) => {
          try {
            const r = evaluate(parseExpression(q.visibleWhen!), req.body.answers);
            return { key: q.key, label: q.label, expression: q.visibleWhen, result: r.value, trace: r.trace };
          } catch (err) {
            return { key: q.key, label: q.label, expression: q.visibleWhen, result: false,
              error: err instanceof ParseError ? err.message : "Invalid rule" };
          }
        });
      res.json({ ...active, validation, ruleTraces });
    }));

  router.get("/forms/:id/analytics", requireAuth, asyncHandler(async (req, res) => {
    const form = await loadAccessibleForm(store, req.params.id, req.user!.id, res);
    if (!form) return;
    const { items } = await store.listSubmissions(form.id, 10_000, 0);
    const events = await store.listEvents(form.id);
    res.json({ analytics: computeAnalytics(form.draftSchema, items, events) });
  }));

  /* ----------------------------- rules playground ---------------------------- */

  router.post("/rules/evaluate", requireAuth,
    validateBody(z.object({
      expression: z.string().min(1).max(2000),
      answers: answersSchema.default({}),
      fieldTypes: z.record(z.string(), z.enum(["string", "number", "boolean"])).optional(),
    })),
    asyncHandler(async (req, res) => {
      try {
        const ast = parseExpression(req.body.expression);
        const typeErrors = req.body.fieldTypes ? typeCheck(ast, req.body.fieldTypes) : [];
        const { value, trace } = evaluate(ast, req.body.answers);
        res.json({ value, trace, typeErrors });
      } catch (err) {
        if (err instanceof ParseError) {
          res.status(400).json({ error: err.message, position: err.position });
          return;
        }
        throw err;
      }
    }));

  // Type-check a rule against a form's questions (used by the builder UI).
  router.post("/forms/:id/rules/check", requireAuth,
    validateBody(z.object({ expression: z.string().min(1).max(2000) })),
    asyncHandler(async (req, res) => {
      const form = await loadAccessibleForm(store, req.params.id, req.user!.id, res);
      if (!form) return;
      try {
        const ast = parseExpression(req.body.expression);
        res.json({ ok: true, typeErrors: typeCheck(ast, fieldTypesOf(form.draftSchema)) });
      } catch (err) {
        if (err instanceof ParseError) {
          res.json({ ok: false, parseError: err.message, position: err.position, typeErrors: [] });
          return;
        }
        throw err;
      }
    }));

  return router;
}
