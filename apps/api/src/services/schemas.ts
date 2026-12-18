import { z } from "zod";

/** Zod schemas mirroring the @dfb/engine domain types, for request validation. */

export const questionSchema = z.object({
  id: z.string().min(1),
  key: z.string().max(128).regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "key must be a valid identifier"),
  label: z.string().min(1),
  type: z.enum(["text", "textarea", "email", "number", "radio", "single_choice", "multi_choice", "boolean", "date"]),
  required: z.boolean().optional(),
  options: z.array(z.string().max(1000)).max(200).optional(),
  placeholder: z.string().optional(),
  helpText: z.string().optional(),
  validation: z.object({
    minLength: z.number().int().nonnegative().optional(),
    maxLength: z.number().int().positive().optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    pattern: z.string().max(256).optional(),
    patternMessage: z.string().optional(),
    customRule: z.string().max(2000).optional(),
    customRuleMessage: z.string().optional(),
  }).optional(),
  visibleWhen: z.string().max(2000).optional(),
});

export const formSchemaSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(2000).optional(),
  questions: z.array(questionSchema).max(200),
  graph: z.object({
    nodes: z.array(z.object({
      id: z.string().min(1),
      type: z.enum(["start", "question", "condition", "submit"]),
      label: z.string(),
      questionId: z.string().optional(),
      expression: z.string().max(2000).optional(),
      position: z.object({ x: z.number(), y: z.number() }).optional(),
    })).max(500),
    edges: z.array(z.object({
      id: z.string().min(1),
      source: z.string().min(1),
      target: z.string().min(1),
      label: z.string().optional(),
    })).max(1000),
  }),
});

export const answersSchema = z.record(
  z.string().max(128),
  z.union([z.string().max(20000), z.number(), z.boolean(), z.array(z.string().max(1000)).max(200), z.null()]),
);

export const registerSchema = z.object({
  name: z.string().min(1).max(100),
  email: z.string().email(),
  password: z.string().min(8).refine(s => Buffer.byteLength(s) <= 72, "Maximum 72 bytes"),
});
export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
