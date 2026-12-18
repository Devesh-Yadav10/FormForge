import { describe, expect, it } from "vitest";
import { validateAnswers } from "../src/validation.js";
import { createSnapshot, diffVersions, restoreAsDraft } from "../src/versioning.js";
import { IdempotencyStore, IdempotencyConflictError } from "../src/idempotency.js";
import type { FormSchema } from "../src/types.js";

const schema: FormSchema = {
  title: "Signup",
  questions: [
    { id: "q1", key: "name", label: "Name", type: "text", required: true, validation: { minLength: 2 } },
    { id: "q2", key: "age", label: "Age", type: "number", required: true, validation: { min: 0, max: 120, customRule: "age >= 18", customRuleMessage: "Adults only" } },
    { id: "q3", key: "secret", label: "Secret", type: "text", required: true },
  ],
  graph: { nodes: [], edges: [] },
};

describe("validation engine", () => {
  it("checks required, length, range and custom rules", () => {
    const r = validateAnswers(schema, { name: "A", age: 12, secret: "x" });
    expect(r.valid).toBe(false);
    expect(r.errors.map((e) => e.key)).toEqual(expect.arrayContaining(["name", "age"]));
    expect(r.errors.find((e) => e.key === "age")?.message).toBe("Adults only");
  });

  it("never validates hidden questions", () => {
    const r = validateAnswers(schema, { name: "Ada", age: 30 }, ["q1", "q2"]);
    expect(r.valid).toBe(true); // q3 is required but inactive
  });
});

describe("versioning", () => {
  const v1 = createSnapshot("form1", 1, schema, "user1");
  const edited: FormSchema = {
    ...schema, title: "Signup v2",
    questions: [
      { ...schema.questions[0], label: "Full name", visibleWhen: "age >= 18" },
      schema.questions[1],
      { id: "q4", key: "city", label: "City", type: "text" },
    ],
  };
  const v2 = createSnapshot("form1", 2, edited, "user1");

  it("snapshots are immutable and independent of the draft", () => {
    expect(Object.isFrozen(v1.schema)).toBe(true);
    expect(Object.isFrozen(v1.schema.questions)).toBe(true);
    edited.questions[0].label = "Mutated after publish";
    expect(v2.schema.questions[0].label).toBe("Full name");
  });

  it("diffs added/removed/changed questions, rules and title", () => {
    const diff = diffVersions(v1, v2);
    expect(diff.addedQuestions.map((q) => q.key)).toEqual(["city"]);
    expect(diff.removedQuestions.map((q) => q.key)).toEqual(["secret"]);
    expect(diff.changedQuestions[0].changes.map((c) => c.field)).toContain("label");
    expect(diff.ruleChanges[0]).toMatchObject({ key: "name", to: "age >= 18" });
    expect(diff.titleChanged).toMatchObject({ from: "Signup", to: "Signup v2" });
    expect(diff.summary).toMatch(/added/);
  });

  it("restores a version as an editable draft copy", () => {
    const draft = restoreAsDraft(v1);
    draft.title = "Changed";
    expect(v1.schema.title).toBe("Signup");
  });
});

describe("idempotency", () => {
  it("executes once per key and replays retries", async () => {
    const store = new IdempotencyStore<{ id: number }>();
    let calls = 0;
    const exec = () => ({ id: ++calls });
    const first = await store.run("key-1", { a: 1 }, exec);
    const retry = await store.run("key-1", { a: 1 }, exec);
    expect(first).toEqual({ result: { id: 1 }, replayed: false });
    expect(retry).toEqual({ result: { id: 1 }, replayed: true });
    expect(calls).toBe(1);
  });

  it("rejects key reuse with a different payload", async () => {
    const store = new IdempotencyStore<string>();
    await store.run("key-2", { a: 1 }, () => "ok");
    await expect(store.run("key-2", { a: 2 }, () => "nope")).rejects.toBeInstanceOf(IdempotencyConflictError);
  });
});
