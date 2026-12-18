/**
 * Repository contract. Two implementations:
 *  - MemoryStore  (zero-setup local dev; data resets on restart)
 *  - PgStore      (PostgreSQL; see schema.sql)
 * Routes depend only on this interface.
 */
import type { Answers, FormSchema, FormVersion } from "@dfb/engine";

export interface User { id: string; email: string; name: string; passwordHash: string; createdAt: string }
export type PublicUser = Omit<User, "passwordHash">;

export interface Form {
  id: string; ownerId: string; title: string;
  draftSchema: FormSchema;
  status: "draft" | "published";
  currentVersionId: string | null;
  /** Optimistic-locking revision; every draft save must present the last seen value. */
  revision: number;
  createdAt: string; updatedAt: string;
}

export interface Collaborator { formId: string; userId: string; email: string; name: string; role: "editor" | "viewer" }
export interface Presence { userId: string; name: string; email: string; lastSeen: string }

export interface Submission {
  id: string; formId: string; versionId: string; versionNumber: number;
  answers: Answers; durationMs: number | null; submittedAt: string;
}

export type EventType = "FORM_STARTED" | "QUESTION_VIEWED" | "ANSWER_UPDATED" | "QUESTION_SKIPPED" | "FORM_SUBMITTED";
export interface FormEvent {
  id: number; formId: string; versionId: string | null; type: EventType;
  questionKey: string | null; sessionId: string | null;
  metadata: Record<string, unknown>; createdAt: string;
}

export class RevisionConflictError extends Error {
  constructor(public currentRevision: number) {
    super(`Draft was changed by someone else (current revision ${currentRevision})`);
    this.name = "RevisionConflictError";
  }
}

export interface Store {
  ping?(): Promise<void>;
  close?(): Promise<void>;
  init(): Promise<void>;
  createUser(email: string, name: string, passwordHash: string): Promise<User>;
  getUserByEmail(email: string): Promise<User | null>;
  getUserById(id: string): Promise<User | null>;

  createForm(ownerId: string, schema: FormSchema): Promise<Form>;
  getForm(id: string): Promise<Form | null>;
  listFormsForUser(userId: string): Promise<Form[]>;
  /** Optimistic locking: throws RevisionConflictError when expectedRevision is stale. */
  updateDraft(id: string, schema: FormSchema, expectedRevision: number): Promise<Form>;
  deleteForm(id: string): Promise<void>;

  publishForm(form: Form, publishedBy: string, note?: string): Promise<FormVersion>;
  listVersions(formId: string): Promise<FormVersion[]>;
  getVersion(formId: string, versionId: string): Promise<FormVersion | null>;
  getCurrentVersion(form: Form): Promise<FormVersion | null>;

  addCollaborator(formId: string, userId: string, role: "editor" | "viewer"): Promise<void>;
  listCollaborators(formId: string): Promise<Collaborator[]>;
  isCollaborator(formId: string, userId: string): Promise<boolean>;
  heartbeat(formId: string, userId: string): Promise<void>;
  listPresence(formId: string): Promise<Presence[]>;

  /**
   * Insert a submission, honouring the idempotency key atomically.
   * Returns replayed=true (and the original submission) on a retry;
   * throws IdempotencyConflictError if the key was used with other answers.
   */
  createSubmissionIdempotent(
    formId: string, version: FormVersion, answers: Answers,
    durationMs: number | null, idempotencyKey: string | null,
  ): Promise<{ submission: Submission; replayed: boolean }>;
  listSubmissions(formId: string, limit: number, offset: number, version?: number): Promise<{ items: Submission[]; total: number }>;

  recordEvent(e: Omit<FormEvent, "id" | "createdAt">): Promise<void>;
  listEvents(formId: string): Promise<FormEvent[]>;
}
