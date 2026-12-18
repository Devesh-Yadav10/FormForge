/**
 * Immutable form versioning: publishing freezes a deep, read-only snapshot of
 * the schema. Submissions always reference the version they were made against,
 * so editing a form never rewrites history. Includes a structural diff
 * (added / removed / changed questions, rules and validation constraints)
 * and restore-to-draft logic.
 */
import type { FormSchema, Question } from "./types.js";

export interface FormVersion {
  id: string;
  formId: string;
  versionNumber: number;
  schema: FormSchema;
  publishedAt: string;
  publishedBy: string;
  note?: string;
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const v of Object.values(value as Record<string, unknown>)) deepFreeze(v);
    Object.freeze(value);
  }
  return value;
}

/** Freeze a draft schema into an immutable published version snapshot. */
export function createSnapshot(
  formId: string, versionNumber: number, schema: FormSchema,
  publishedBy: string, note?: string, id?: string,
): FormVersion {
  return deepFreeze({
    id: id ?? `v${versionNumber}-${formId}`,
    formId, versionNumber,
    schema: clone(schema),
    publishedAt: new Date().toISOString(),
    publishedBy, note,
  });
}

export interface FieldChange { field: string; from: unknown; to: unknown }
export interface QuestionChange { questionId: string; key: string; label: string; changes: FieldChange[] }
export interface VersionDiff {
  fromVersion: number;
  toVersion: number;
  titleChanged: FieldChange | null;
  addedQuestions: Question[];
  removedQuestions: Question[];
  changedQuestions: QuestionChange[];
  /** Subset of changes touching conditional-logic rules. */
  ruleChanges: { questionId: string; key: string; from?: string; to?: string }[];
  /** Subset of changes touching validation constraints. */
  validationChanges: { questionId: string; key: string; from: unknown; to: unknown }[];
  graphChanged: boolean;
  summary: string;
}

const COMPARED_FIELDS: (keyof Question)[] = [
  "key", "label", "type", "required", "options", "placeholder", "helpText", "visibleWhen", "validation",
];
const eq = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Structural diff between two published versions. */
export function diffVersions(from: FormVersion, to: FormVersion): VersionDiff {
  const a = new Map(from.schema.questions.map((q) => [q.id, q]));
  const b = new Map(to.schema.questions.map((q) => [q.id, q]));
  const added = to.schema.questions.filter((q) => !a.has(q.id));
  const removed = from.schema.questions.filter((q) => !b.has(q.id));
  const changed: QuestionChange[] = [];
  const ruleChanges: VersionDiff["ruleChanges"] = [];
  const validationChanges: VersionDiff["validationChanges"] = [];

  for (const q of to.schema.questions) {
    const prev = a.get(q.id);
    if (!prev) continue;
    const changes: FieldChange[] = [];
    for (const field of COMPARED_FIELDS)
      if (!eq(prev[field], q[field])) changes.push({ field, from: prev[field] ?? null, to: q[field] ?? null });
    if (changes.length) changed.push({ questionId: q.id, key: q.key, label: q.label, changes });
    if (!eq(prev.visibleWhen, q.visibleWhen))
      ruleChanges.push({ questionId: q.id, key: q.key, from: prev.visibleWhen, to: q.visibleWhen });
    if (!eq(prev.validation, q.validation))
      validationChanges.push({ questionId: q.id, key: q.key, from: prev.validation ?? null, to: q.validation ?? null });
  }

  const graphChanged = !eq(from.schema.graph, to.schema.graph);
  const parts = [
    added.length && `${added.length} question(s) added`,
    removed.length && `${removed.length} question(s) removed`,
    changed.length && `${changed.length} question(s) changed`,
    graphChanged && "workflow graph changed",
  ].filter(Boolean);

  return {
    fromVersion: from.versionNumber, toVersion: to.versionNumber,
    titleChanged: from.schema.title !== to.schema.title
      ? { field: "title", from: from.schema.title, to: to.schema.title } : null,
    addedQuestions: added, removedQuestions: removed, changedQuestions: changed,
    ruleChanges, validationChanges, graphChanged,
    summary: parts.length ? parts.join(", ") : "No changes",
  };
}

/**
 * Restore a published version as the new draft. The version itself stays
 * immutable; the caller saves the returned schema as the draft (with a new
 * revision number, so optimistic locking still applies).
 */
export function restoreAsDraft(version: FormVersion): FormSchema {
  return clone(version.schema);
}
