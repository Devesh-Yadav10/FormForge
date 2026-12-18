/** Shared domain types for the Dynamic Form Builder engines. */

export type AnswerValue = string | number | boolean | string[] | null | undefined;
export type Answers = Record<string, AnswerValue>;

export type QuestionType =
  | "text" | "textarea" | "email" | "number"
  | "radio" | "single_choice" | "multi_choice" | "boolean" | "date";

export interface ValidationRules {
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  /** Regular-expression source the (string) answer must match. */
  pattern?: string;
  patternMessage?: string;
  /** Rule expression, e.g. `years >= 0 AND years <= 60`. Must evaluate true. */
  customRule?: string;
  customRuleMessage?: string;
}

export interface Question {
  id: string;
  /** Stable machine key used in answers and rule expressions, e.g. "years_experience". */
  key: string;
  label: string;
  type: QuestionType;
  required?: boolean;
  options?: string[];
  placeholder?: string;
  helpText?: string;
  validation?: ValidationRules;
  /** Rule expression; the question is shown only when it evaluates true. */
  visibleWhen?: string;
}

export type GraphNodeType = "start" | "question" | "condition" | "submit";

export interface GraphNode {
  id: string;
  type: GraphNodeType;
  label: string;
  /** For type="question": the Question.id this node renders. */
  questionId?: string;
  /** For type="condition": rule expression deciding the YES/NO branch. */
  expression?: string;
  position?: { x: number; y: number };
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  /** Branch label for edges leaving a condition node. */
  label?: "YES" | "NO" | string;
}

export interface WorkflowGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface FormSchema {
  title: string;
  description?: string;
  questions: Question[];
  graph: WorkflowGraph;
}
