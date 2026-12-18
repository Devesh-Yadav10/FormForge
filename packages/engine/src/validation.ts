/**
 * Dynamic validation engine. Rules live on each question in the schema, so
 * validation is data-driven: required, length, numeric range, regex pattern
 * and arbitrary custom rule expressions evaluated by the expression engine.
 *
 * Key rule: a hidden (inactive) question is never validated — a mandatory
 * question on a branch the respondent did not take must not block submission.
 */
import { RE2JS } from "re2js";
import type { Answers, AnswerValue, FormSchema, Question } from "./types.js";
import { evaluateExpression } from "./expression.js";

export interface FieldError { questionId: string; key: string; message: string }
export interface ValidationResult { valid: boolean; errors: FieldError[] }

const isEmpty = (v: AnswerValue): boolean =>
  v === undefined || v === null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && v.length === 0);

function validateQuestion(q: Question, value: AnswerValue, answers: Answers): string[] {
  const errors: string[] = [];
  const rules = q.validation ?? {};
  if (isEmpty(value)) {
    if (q.required) errors.push(`"${q.label}" is required`);
    return errors;
  }
  if (q.type === "multi_choice" ? !Array.isArray(value)
      : typeof value !== (q.type === "number" ? "number" : q.type === "boolean" ? "boolean" : "string"))
    return [`Invalid answer type for "${q.label}"`];
  switch (q.type) {
    case "number": {
      const n = typeof value === "number" ? value : Number(value);
      if (Number.isNaN(n)) { errors.push(`"${q.label}" must be a number`); break; }
      if (rules.min !== undefined && n < rules.min) errors.push(`"${q.label}" must be at least ${rules.min}`);
      if (rules.max !== undefined && n > rules.max) errors.push(`"${q.label}" must be at most ${rules.max}`);
      break;
    }
    case "email":
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value)))
        errors.push(`"${q.label}" must be a valid email address`);
      break;
    case "radio":
    case "single_choice":
      if (q.options && !q.options.includes(String(value)))
        errors.push(`"${q.label}" must be one of: ${q.options.join(", ")}`);
      break;
    case "multi_choice": {
      const arr = Array.isArray(value) ? value : [String(value)];
      if (q.options) for (const v of arr)
        if (!q.options.includes(v)) errors.push(`"${v}" is not a valid option for "${q.label}"`);
      break;
    }
    case "boolean":
      if (typeof value !== "boolean") errors.push(`"${q.label}" must be true or false`);
      break;
    case "date":
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value)) || Number.isNaN(Date.parse(String(value))) || new Date(String(value)).toISOString().slice(0,10) !== value) errors.push(`"${q.label}" must be a valid date`);
      break;
    default:
      break;
  }
  if (typeof value === "string") {
    if (rules.minLength !== undefined && value.length < rules.minLength)
      errors.push(`"${q.label}" must be at least ${rules.minLength} characters`);
    if (rules.maxLength !== undefined && value.length > rules.maxLength)
      errors.push(`"${q.label}" must be at most ${rules.maxLength} characters`);
    if (rules.pattern) {
      try {
        if (!RE2JS.compile(rules.pattern).matcher(value).find())
          errors.push(rules.patternMessage ?? `"${q.label}" has an invalid format`);
      } catch { errors.push(`Invalid pattern for "${q.label}"`); }
    }
  }
  if (rules.customRule) {
    try {
      const ok = evaluateExpression(rules.customRule, { ...answers, [q.key]: value }).value;
      if (!ok) errors.push(rules.customRuleMessage ?? `"${q.label}" does not satisfy rule: ${rules.customRule}`);
    } catch {
      errors.push(`"${q.label}" has an invalid validation rule: ${rules.customRule}`);
    }
  }
  return errors;
}

/**
 * Validate answers against a schema. When `activeQuestionIds` is given, only
 * those questions are checked (hidden questions are skipped entirely).
 */
export function validateAnswers(
  schema: FormSchema, answers: Answers, activeQuestionIds?: string[],
): ValidationResult {
  const active = activeQuestionIds ? new Set(activeQuestionIds) : null;
  const errors: FieldError[] = [];
  for (const q of schema.questions) {
    if (active && !active.has(q.id)) continue;
    for (const message of validateQuestion(q, answers[q.key], answers))
      errors.push({ questionId: q.id, key: q.key, message });
  }
  return { valid: errors.length === 0, errors };
}
