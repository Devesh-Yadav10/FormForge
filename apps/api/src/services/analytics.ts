import { evaluateActiveQuestions, type FormSchema } from "@dfb/engine";
import type { FormEvent, Submission } from "../db/store.js";

export interface FormAnalytics {
  totalSubmissions: number;
  totalStarted: number;
  completionRate: number | null; // submitted / started, null when no starts recorded
  averageCompletionMs: number | null;
  /** Per-question: how often viewed vs answered (drop-off signal). */
  dropOff: { key: string; label: string; viewed: number; answered: number; dropOffRate: number | null }[];
  /** Most frequently selected answers for choice questions. */
  topAnswers: { key: string; label: string; counts: { value: string; count: number }[] }[];
  /** Submissions per day (ISO date -> count), ascending. */
  submissionsByDay: { day: string; count: number }[];
  /** How often each condition branch was taken across submissions. */
  branchUsage: { nodeId: string; label: string; expression: string; yes: number; no: number; notEvaluated: number }[];
}

/** Aggregate submissions + the event stream into dashboard analytics. */
export function computeAnalytics(
  schema: FormSchema, submissions: Submission[], events: FormEvent[],
): FormAnalytics {
  const started = events.filter((e) => e.type === "FORM_STARTED").length;
  const durations = submissions.map((s) => s.durationMs).filter((d): d is number => d != null);

  const dropOff = schema.questions.map((q) => {
    const viewed = events.filter((e) => e.type === "QUESTION_VIEWED" && e.questionKey === q.key).length;
    const answered = submissions.filter((s) => {
      const v = s.answers[q.key];
      return v !== undefined && v !== null && v !== "";
    }).length;
    return {
      key: q.key, label: q.label, viewed, answered,
      dropOffRate: viewed > 0 ? Math.max(0, 1 - answered / viewed) : null,
    };
  });

  const topAnswers = schema.questions
    .filter((q) => q.type === "radio" || q.type === "single_choice" || q.type === "multi_choice" || q.type === "boolean")
    .map((q) => {
      const counts = new Map<string, number>();
      for (const s of submissions) {
        const v = s.answers[q.key];
        for (const item of Array.isArray(v) ? v : v == null || v === "" ? [] : [String(v)])
          counts.set(item, (counts.get(item) ?? 0) + 1);
      }
      return {
        key: q.key, label: q.label,
        counts: [...counts.entries()].map(([value, count]) => ({ value, count }))
          .sort((a, b) => b.count - a.count),
      };
    });

  const byDay = new Map<string, number>();
  for (const s of submissions) {
    const day = s.submittedAt.slice(0, 10);
    byDay.set(day, (byDay.get(day) ?? 0) + 1);
  }

  const branchMap = new Map<string, FormAnalytics["branchUsage"][number]>();
  for (const s of submissions) {
    for (const trace of evaluateActiveQuestions(schema, s.answers).conditionTraces) {
      if (!branchMap.has(trace.nodeId))
        branchMap.set(trace.nodeId, {
          nodeId: trace.nodeId, label: trace.label, expression: trace.expression,
          yes: 0, no: 0, notEvaluated: 0,
        });
      const entry = branchMap.get(trace.nodeId)!;
      if (trace.result === true) entry.yes++;
      else if (trace.result === false) entry.no++;
      else entry.notEvaluated++;
    }
  }

  return {
    totalSubmissions: submissions.length,
    totalStarted: started,
    completionRate: started > 0 ? submissions.length / started : null,
    averageCompletionMs: durations.length
      ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null,
    dropOff, topAnswers,
    submissionsByDay: [...byDay.entries()].sort().map(([day, count]) => ({ day, count })),
    branchUsage: [...branchMap.values()],
  };
}
