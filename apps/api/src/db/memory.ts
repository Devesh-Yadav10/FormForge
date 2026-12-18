import { randomUUID } from "node:crypto";
import {
  createSnapshot, fingerprint, IdempotencyConflictError,
  type Answers, type FormSchema, type FormVersion,
} from "@dfb/engine";
import {
  RevisionConflictError, type Collaborator, type Form, type FormEvent,
  type Presence, type Store, type Submission, type User,
} from "./store.js";

const now = () => new Date().toISOString();
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** In-memory Store for zero-setup local development and demos. */
export class MemoryStore implements Store {
  private users = new Map<string, User>();
  private forms = new Map<string, Form>();
  private versions = new Map<string, FormVersion[]>();
  private collaborators: { formId: string; userId: string; role: "editor" | "viewer" }[] = [];
  private presence = new Map<string, Map<string, string>>();
  private submissions: Submission[] = [];
  private idempotency = new Map<string, { fingerprint: string; submissionId: string }>();
  private events: FormEvent[] = [];
  private eventSeq = 0;

  async init(): Promise<void> { /* nothing to migrate */ }

  async createUser(email: string, name: string, passwordHash: string): Promise<User> {
    const user: User = { id: randomUUID(), email, name, passwordHash, createdAt: now() };
    if ([...this.users.values()].some(u => u.email === email)) throw Object.assign(new Error("Duplicate user"),{code:"23505"});
    this.users.set(user.id, user);
    return clone(user);
  }
  async getUserByEmail(email: string) {
    return clone([...this.users.values()].find((u) => u.email === email) ?? null);
  }
  async getUserById(id: string) { return clone(this.users.get(id) ?? null); }

  async createForm(ownerId: string, schema: FormSchema): Promise<Form> {
    const form: Form = {
      id: randomUUID(), ownerId, title: schema.title, draftSchema: clone(schema),
      status: "draft", currentVersionId: null, revision: 1, createdAt: now(), updatedAt: now(),
    };
    this.forms.set(form.id, form);
    this.versions.set(form.id, []);
    return clone(form);
  }
  async getForm(id: string) { return clone(this.forms.get(id) ?? null); }
  async listFormsForUser(userId: string): Promise<Form[]> {
    const shared = new Set(this.collaborators.filter((c) => c.userId === userId).map((c) => c.formId));
    return clone([...this.forms.values()]
      .filter((f) => f.ownerId === userId || shared.has(f.id))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
  }
  async updateDraft(id: string, schema: FormSchema, expectedRevision: number): Promise<Form> {
    const form = this.forms.get(id);
    if (!form) throw new Error("Form not found");
    if (form.revision !== expectedRevision) throw new RevisionConflictError(form.revision);
    form.draftSchema = clone(schema);
    form.title = schema.title;
    form.revision += 1;
    form.updatedAt = now();
    return clone(form);
  }
  async deleteForm(id: string): Promise<void> {
    this.forms.delete(id); this.versions.delete(id);
    this.submissions = this.submissions.filter((s) => s.formId !== id);
    this.events = this.events.filter((e) => e.formId !== id);
  }

  async publishForm(form: Form, publishedBy: string, note?: string): Promise<FormVersion> {
    const revision = this.forms.get(form.id)?.revision ?? 0;
    if (revision !== form.revision) throw new RevisionConflictError(revision);
    const list = this.versions.get(form.id) ?? [];
    const version = createSnapshot(form.id, list.length + 1, form.draftSchema, publishedBy, note, randomUUID());
    list.push(version);
    this.versions.set(form.id, list);
    const stored = this.forms.get(form.id)!;
    stored.status = "published";
    stored.currentVersionId = version.id;
    stored.updatedAt = now();
    return clone(version);
  }
  async listVersions(formId: string) { return clone(this.versions.get(formId) ?? []); }
  async getVersion(formId: string, versionId: string) {
    return clone((this.versions.get(formId) ?? []).find((v) => v.id === versionId) ?? null);
  }
  async getCurrentVersion(form: Form) {
    if (!form.currentVersionId) return null;
    return this.getVersion(form.id, form.currentVersionId);
  }

  async addCollaborator(formId: string, userId: string, role: "editor" | "viewer"): Promise<void> {
    this.collaborators = this.collaborators.filter((c) => !(c.formId === formId && c.userId === userId));
    this.collaborators.push({ formId, userId, role });
  }
  async listCollaborators(formId: string): Promise<Collaborator[]> {
    return this.collaborators.filter((c) => c.formId === formId).map((c) => {
      const u = this.users.get(c.userId);
      return { ...c, email: u?.email ?? "", name: u?.name ?? "" };
    });
  }
  async isCollaborator(formId: string, userId: string): Promise<boolean> {
    return this.collaborators.some((c) => c.formId === formId && c.userId === userId);
  }
  async heartbeat(formId: string, userId: string): Promise<void> {
    if (!this.presence.has(formId)) this.presence.set(formId, new Map());
    this.presence.get(formId)!.set(userId, now());
  }
  async listPresence(formId: string): Promise<Presence[]> {
    const cutoff = Date.now() - 30_000;
    return [...(this.presence.get(formId) ?? new Map()).entries()]
      .filter(([, seen]) => Date.parse(seen) > cutoff)
      .map(([userId, lastSeen]) => {
        const u = this.users.get(userId);
        return { userId, name: u?.name ?? "", email: u?.email ?? "", lastSeen };
      });
  }

  async createSubmissionIdempotent(
    formId: string, version: FormVersion, answers: Answers,
    durationMs: number | null, idempotencyKey: string | null,
  ): Promise<{ submission: Submission; replayed: boolean }> {
    if (idempotencyKey) {
      const existing = this.idempotency.get(idempotencyKey);
      if (existing) {
        if (existing.fingerprint !== fingerprint({ formId, versionId: version.id, answers }))
          throw new IdempotencyConflictError(idempotencyKey);
        const submission = this.submissions.find((s) => s.id === existing.submissionId)!;
        return { submission: clone(submission), replayed: true };
      }
    }
    const submission: Submission = {
      id: randomUUID(), formId, versionId: version.id,
      versionNumber: version.versionNumber, answers: clone(answers),
      durationMs, submittedAt: now(),
    };
    this.submissions.push(submission);
    if (idempotencyKey)
      this.idempotency.set(idempotencyKey, { fingerprint: fingerprint({ formId, versionId: version.id, answers }), submissionId: submission.id });
    return { submission: clone(submission), replayed: false };
  }
  async listSubmissions(formId: string, limit: number, offset: number, version?: number) {
    const all = this.submissions.filter((s) => s.formId === formId && (!version || s.versionNumber === version))
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
    return { items: clone(all.slice(offset, offset + limit)), total: all.length };
  }

  async recordEvent(e: Omit<FormEvent, "id" | "createdAt">): Promise<void> {
    this.events.push({ ...e, id: ++this.eventSeq, createdAt: now() });
  }
  async listEvents(formId: string): Promise<FormEvent[]> {
    return clone(this.events.filter((e) => e.formId === formId));
  }
}
