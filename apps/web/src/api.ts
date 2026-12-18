/** Typed API client. Token lives in localStorage; all calls go to the Express API. */

export type AnswerValue = string | number | boolean | string[] | null;
export type Answers = Record<string, AnswerValue>;

export interface ValidationRules {
  minLength?: number; maxLength?: number; min?: number; max?: number;
  pattern?: string; patternMessage?: string; customRule?: string; customRuleMessage?: string;
}
export interface Question {
  id: string; key: string; label: string;
  type: "text" | "textarea" | "email" | "number" | "radio" | "single_choice" | "multi_choice" | "boolean" | "date";
  required?: boolean; options?: string[]; placeholder?: string; helpText?: string;
  validation?: ValidationRules; visibleWhen?: string;
}
export interface GraphNode {
  id: string; type: "start" | "question" | "condition" | "submit"; label: string;
  questionId?: string; expression?: string; position?: { x: number; y: number };
}
export interface GraphEdge { id: string; source: string; target: string; label?: string }
export interface FormSchema {
  title: string; description?: string; questions: Question[];
  graph: { nodes: GraphNode[]; edges: GraphEdge[] };
}
export interface Form {
  id: string; ownerId: string; title: string; draftSchema: FormSchema;
  status: "draft" | "published"; currentVersionId: string | null;
  revision: number; createdAt: string; updatedAt: string; questionCount?: number;
}
export interface TraceNode { label: string; status: "TRUE" | "FALSE" | "NOT_EVALUATED"; children: TraceNode[] }
export interface User { id: string; email: string; name: string }

const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? (import.meta.env.DEV ? "http://localhost:4000" : "");

export class ApiError extends Error {
  constructor(message: string, public status: number, public body: Record<string, unknown>) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (import.meta.env.MODE === "demo") {
    const { demoRequest } = await import("./demo");
    return demoRequest(path,init) as T;
  }
  const token = localStorage.getItem("dfb_token");
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.status === 401 && token && !path.startsWith("/api/auth/") && !path.startsWith("/api/public/")) {
    clearSession();
    window.location.assign("/login");
  }
  if (!res.ok) throw new ApiError(String(body.error ?? `Request failed (${res.status})`), res.status, body);
  return body as T;
}

export const getUser = (): User | null => {
  if (import.meta.env.MODE === "demo") return {id:"demo",name:"Demo",email:""};
  try { return JSON.parse(localStorage.getItem("dfb_user") ?? "null") as User | null; }
  catch { return null; }
};
export const setSession = (token: string, user: User) => {
  localStorage.setItem("dfb_token", token);
  localStorage.setItem("dfb_user", JSON.stringify(user));
};
export const clearSession = () => {
  localStorage.removeItem("dfb_token");
  localStorage.removeItem("dfb_user");
};
