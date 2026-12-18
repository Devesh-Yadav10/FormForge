import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import {
  createSnapshot, fingerprint, IdempotencyConflictError,
  type Answers, type FormSchema, type FormVersion,
} from "@dfb/engine";
import {
  RevisionConflictError, type Collaborator, type Form, type FormEvent,
  type Presence, type Store, type Submission, type User,
} from "./store.js";

const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v));
const toUser = (r: Record<string, unknown>): User => ({
  id: r.id as string, email: r.email as string, name: r.name as string,
  passwordHash: r.password_hash as string, createdAt: iso(r.created_at),
});
const toForm = (r: Record<string, unknown>): Form => ({
  id: r.id as string, ownerId: r.owner_id as string, title: r.title as string,
  draftSchema: r.draft_schema as FormSchema,
  status: r.status as Form["status"],
  currentVersionId: (r.current_version_id as string) ?? null,
  revision: r.revision as number,
  createdAt: iso(r.created_at), updatedAt: iso(r.updated_at),
});
const toVersion = (r: Record<string, unknown>): FormVersion => ({
  id: r.id as string, formId: r.form_id as string,
  versionNumber: r.version_number as number, schema: r.schema as FormSchema,
  publishedAt: iso(r.published_at), publishedBy: r.published_by as string,
  note: (r.note as string) ?? undefined,
});

/** PostgreSQL Store. Selected automatically when DATABASE_URL is set. */
export class PgStore implements Store {
  private pool: pg.Pool;
  constructor(connectionString: string) { this.pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 3000, statement_timeout: 15000 });
    this.pool.on("error", err => console.error("Idle PostgreSQL connection failed", err.name));
  }

  async ping() { await this.pool.query("SELECT 1"); }
  async close() { await this.pool.end(); }
  async init(): Promise<void> {
    const here = dirname(fileURLToPath(import.meta.url));
    // schema.sql sits next to this file in src; in dist builds it is copied by tsc? No —
    // resolve from the source tree so both `tsx` dev and compiled runs find it.
    const candidates = [join(here, "schema.sql"), join(here, "../../src/db/schema.sql")];
    let sql = "";
    for (const c of candidates) { try { sql = readFileSync(c, "utf8"); break; } catch { /* try next */ } }
    if (!sql) throw new Error("schema.sql not found next to the API build");
    await this.pool.query(sql);
  }

  async createUser(email: string, name: string, passwordHash: string): Promise<User> {
    const { rows } = await this.pool.query(
      "INSERT INTO users(id,email,name,password_hash) VALUES($1,$2,$3,$4) RETURNING *",
      [randomUUID(), email, name, passwordHash]);
    return toUser(rows[0]);
  }
  async getUserByEmail(email: string) {
    const { rows } = await this.pool.query("SELECT * FROM users WHERE email=$1", [email]);
    return rows[0] ? toUser(rows[0]) : null;
  }
  async getUserById(id: string) {
    const { rows } = await this.pool.query("SELECT * FROM users WHERE id=$1", [id]);
    return rows[0] ? toUser(rows[0]) : null;
  }

  async createForm(ownerId: string, schema: FormSchema): Promise<Form> {
    const { rows } = await this.pool.query(
      "INSERT INTO forms(id,owner_id,title,draft_schema) VALUES($1,$2,$3,$4) RETURNING *",
      [randomUUID(), ownerId, schema.title, JSON.stringify(schema)]);
    return toForm(rows[0]);
  }
  async getForm(id: string) {
    const { rows } = await this.pool.query("SELECT * FROM forms WHERE id=$1", [id]);
    return rows[0] ? toForm(rows[0]) : null;
  }
  async listFormsForUser(userId: string): Promise<Form[]> {
    const { rows } = await this.pool.query(
      `SELECT DISTINCT f.* FROM forms f
       LEFT JOIN form_collaborators c ON c.form_id = f.id
       WHERE f.owner_id=$1 OR c.user_id=$1 ORDER BY f.updated_at DESC`, [userId]);
    return rows.map(toForm);
  }
  async updateDraft(id: string, schema: FormSchema, expectedRevision: number): Promise<Form> {
    // Single-statement optimistic lock: the UPDATE only lands if the revision
    // still matches what the editor last saw.
    const { rows } = await this.pool.query(
      `UPDATE forms SET draft_schema=$2, title=$3, revision=revision+1, updated_at=now()
       WHERE id=$1 AND revision=$4 RETURNING *`,
      [id, JSON.stringify(schema), schema.title, expectedRevision]);
    if (rows[0]) return toForm(rows[0]);
    const current = await this.getForm(id);
    if (!current) throw new Error("Form not found");
    throw new RevisionConflictError(current.revision);
  }
  async deleteForm(id: string): Promise<void> {
    await this.pool.query("DELETE FROM forms WHERE id=$1", [id]);
  }

  async publishForm(form: Form, publishedBy: string, note?: string): Promise<FormVersion> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const lock = await client.query("SELECT revision FROM forms WHERE id=$1 FOR UPDATE", [form.id]);
      if (lock.rows[0]?.revision !== form.revision) throw new RevisionConflictError(lock.rows[0]?.revision ?? 0);
      const { rows: count } = await client.query(
        "SELECT COALESCE(MAX(version_number),0)+1 AS next FROM form_versions WHERE form_id=$1", [form.id]);
      const version = createSnapshot(form.id, count[0].next, form.draftSchema, publishedBy, note, randomUUID());
      await client.query(
        "INSERT INTO form_versions(id,form_id,version_number,schema,published_by,note) VALUES($1,$2,$3,$4,$5,$6)",
        [version.id, form.id, version.versionNumber, JSON.stringify(version.schema), publishedBy, note ?? null]);
      for (const [i, q] of version.schema.questions.entries())
        await client.query(
          `INSERT INTO questions(id,version_id,key,label,type,required,position,definition)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
          [q.id, version.id, q.key, q.label, q.type, !!q.required, i, JSON.stringify(q)]);
      await client.query(
        "UPDATE forms SET status='published', current_version_id=$2, updated_at=now() WHERE id=$1",
        [form.id, version.id]);
      await client.query("COMMIT");
      return version;
    } catch (err) { await client.query("ROLLBACK"); throw err; }
    finally { client.release(); }
  }
  async listVersions(formId: string): Promise<FormVersion[]> {
    const { rows } = await this.pool.query(
      "SELECT * FROM form_versions WHERE form_id=$1 ORDER BY version_number", [formId]);
    return rows.map(toVersion);
  }
  async getVersion(formId: string, versionId: string) {
    const { rows } = await this.pool.query(
      "SELECT * FROM form_versions WHERE form_id=$1 AND id=$2", [formId, versionId]);
    return rows[0] ? toVersion(rows[0]) : null;
  }
  async getCurrentVersion(form: Form) {
    return form.currentVersionId ? this.getVersion(form.id, form.currentVersionId) : null;
  }

  async addCollaborator(formId: string, userId: string, role: "editor" | "viewer"): Promise<void> {
    await this.pool.query(
      `INSERT INTO form_collaborators(form_id,user_id,role) VALUES($1,$2,$3)
       ON CONFLICT (form_id,user_id) DO UPDATE SET role=EXCLUDED.role`, [formId, userId, role]);
  }
  async listCollaborators(formId: string): Promise<Collaborator[]> {
    const { rows } = await this.pool.query(
      `SELECT c.form_id, c.user_id, c.role, u.email, u.name FROM form_collaborators c
       JOIN users u ON u.id=c.user_id WHERE c.form_id=$1`, [formId]);
    return rows.map((r) => ({
      formId: r.form_id, userId: r.user_id, role: r.role, email: r.email, name: r.name,
    }));
  }
  async isCollaborator(formId: string, userId: string): Promise<boolean> {
    const { rows } = await this.pool.query(
      "SELECT 1 FROM form_collaborators WHERE form_id=$1 AND user_id=$2", [formId, userId]);
    return rows.length > 0;
  }
  async heartbeat(formId: string, userId: string): Promise<void> {
    await this.pool.query(
      `INSERT INTO presence(form_id,user_id,last_seen) VALUES($1,$2,now())
       ON CONFLICT (form_id,user_id) DO UPDATE SET last_seen=now()`, [formId, userId]);
  }
  async listPresence(formId: string): Promise<Presence[]> {
    const { rows } = await this.pool.query(
      `SELECT p.user_id, p.last_seen, u.name, u.email FROM presence p
       JOIN users u ON u.id=p.user_id
       WHERE p.form_id=$1 AND p.last_seen > now() - interval '30 seconds'`, [formId]);
    return rows.map((r) => ({
      userId: r.user_id, name: r.name, email: r.email, lastSeen: iso(r.last_seen),
    }));
  }

  async createSubmissionIdempotent(
    formId: string, version: FormVersion, answers: Answers,
    durationMs: number | null, idempotencyKey: string | null,
  ): Promise<{ submission: Submission; replayed: boolean }> {
    const fp = fingerprint({ formId, versionId: version.id, answers });
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      if (idempotencyKey) {
        // A row lock alone cannot serialize first use of an absent key.
        await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [idempotencyKey]);
        const { rows } = await client.query(
          "SELECT * FROM idempotency_keys WHERE key=$1 FOR UPDATE", [idempotencyKey]);
        if (rows[0]) {
          if (rows[0].fingerprint !== fp) throw new IdempotencyConflictError(idempotencyKey);
          const { rows: subs } = await client.query(
            "SELECT * FROM submissions WHERE id=$1", [rows[0].submission_id]);
          await client.query("COMMIT");
          return { submission: this.toSubmission(subs[0], version.versionNumber), replayed: true };
        }
      }
      const id = randomUUID();
      const { rows } = await client.query(
        `INSERT INTO submissions(id,form_id,version_id,answers,duration_ms)
         VALUES($1,$2,$3,$4,$5) RETURNING *`,
        [id, formId, version.id, JSON.stringify(answers), durationMs]);
      if (idempotencyKey)
        await client.query(
          "INSERT INTO idempotency_keys(key,form_id,fingerprint,submission_id) VALUES($1,$2,$3,$4)",
          [idempotencyKey, formId, fp, id]);
      await client.query("COMMIT");
      return { submission: this.toSubmission(rows[0], version.versionNumber), replayed: false };
    } catch (err) { await client.query("ROLLBACK"); throw err; }
    finally { client.release(); }
  }
  private toSubmission(r: Record<string, unknown>, versionNumber: number): Submission {
    return {
      id: r.id as string, formId: r.form_id as string, versionId: r.version_id as string,
      versionNumber, answers: r.answers as Answers,
      durationMs: (r.duration_ms as number) ?? null, submittedAt: iso(r.submitted_at),
    };
  }
  async listSubmissions(formId: string, limit: number, offset: number, version?: number) {
    const { rows } = await this.pool.query(
      `SELECT s.*, v.version_number FROM submissions s
       JOIN form_versions v ON v.id=s.version_id
       WHERE s.form_id=$1 AND ($4::int IS NULL OR v.version_number=$4) ORDER BY s.submitted_at DESC, s.id LIMIT $2 OFFSET $3`,
      [formId, limit, offset, version ?? null]);
    const { rows: count } = await this.pool.query(
      "SELECT COUNT(*)::int AS total FROM submissions s JOIN form_versions v ON v.id=s.version_id WHERE s.form_id=$1 AND ($2::int IS NULL OR v.version_number=$2)", [formId, version ?? null]);
    return {
      items: rows.map((r) => this.toSubmission(r, r.version_number)),
      total: count[0].total as number,
    };
  }

  async recordEvent(e: Omit<FormEvent, "id" | "createdAt">): Promise<void> {
    await this.pool.query(
      `INSERT INTO events(form_id,version_id,type,question_key,session_id,metadata)
       VALUES($1,$2,$3,$4,$5,$6)`,
      [e.formId, e.versionId, e.type, e.questionKey, e.sessionId, JSON.stringify(e.metadata)]);
  }
  async listEvents(formId: string): Promise<FormEvent[]> {
    const { rows } = await this.pool.query(
      "SELECT * FROM events WHERE form_id=$1 ORDER BY created_at", [formId]);
    return rows.map((r) => ({
      id: Number(r.id), formId: r.form_id, versionId: r.version_id, type: r.type,
      questionKey: r.question_key, sessionId: r.session_id,
      metadata: r.metadata, createdAt: iso(r.created_at),
    }));
  }
}
