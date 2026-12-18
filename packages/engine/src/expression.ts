/**
 * Hand-written rule expression engine.
 *
 * Pipeline: source text -> tokenizer -> recursive-descent parser -> AST
 *           -> type checker -> short-circuit evaluator with a trace.
 *
 * Grammar (lowest to highest precedence):
 *   expr       := orExpr
 *   orExpr     := andExpr (OR andExpr)*
 *   andExpr    := notExpr (AND notExpr)*
 *   notExpr    := NOT notExpr | comparison
 *   comparison := primary ((==|!=|>|>=|<|<=) primary)?
 *   primary    := "(" expr ")" | literal | fieldRef
 *   literal    := number | "string" | 'string' | true | false
 *   fieldRef   := identifier            (a question key, e.g. years_experience)
 */
import type { Answers, AnswerValue } from "./types.js";

export type ComparisonOp = "==" | "!=" | ">" | ">=" | "<" | "<=";

export type AstNode =
  | { kind: "literal"; value: string | number | boolean; position: number }
  | { kind: "field"; name: string; position: number }
  | { kind: "comparison"; op: ComparisonOp; left: AstNode; right: AstNode; position: number }
  | { kind: "and" | "or"; left: AstNode; right: AstNode; position: number }
  | { kind: "not"; operand: AstNode; position: number };

export class ParseError extends Error {
  constructor(message: string, public position: number) {
    super(`${message} (at position ${position})`);
    this.name = "ParseError";
  }
}

/* ---------------------------------- tokens --------------------------------- */

type TokenKind = "number" | "string" | "boolean" | "ident" | "op" | "lparen" | "rparen" | "and" | "or" | "not" | "eof";
interface Token { kind: TokenKind; text: string; value?: string | number | boolean; position: number }

const OPS: ComparisonOp[] = ["==", "!=", ">=", "<=", ">", "<"];

export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (/\s/.test(ch)) { i++; continue; }
    const start = i;
    if (ch === "(") { tokens.push({ kind: "lparen", text: ch, position: start }); i++; continue; }
    if (ch === ")") { tokens.push({ kind: "rparen", text: ch, position: start }); i++; continue; }
    if (ch === '"' || ch === "'") {
      let j = i + 1, out = "";
      while (j < source.length && source[j] !== ch) {
        if (source[j] === "\\" && j + 1 < source.length) { out += source[j + 1]; j += 2; }
        else { out += source[j]; j++; }
      }
      if (j >= source.length) throw new ParseError("Unterminated string literal", start);
      tokens.push({ kind: "string", text: source.slice(i, j + 1), value: out, position: start });
      i = j + 1; continue;
    }
    if (/[0-9]/.test(ch) || (ch === "-" && /[0-9]/.test(source[i + 1] ?? ""))) {
      let j = i + 1;
      while (j < source.length && /[0-9.]/.test(source[j])) j++;
      const text = source.slice(i, j);
      const value = Number(text);
      if (Number.isNaN(value)) throw new ParseError(`Invalid number "${text}"`, start);
      tokens.push({ kind: "number", text, value, position: start });
      i = j; continue;
    }
    const op = OPS.find((o) => source.startsWith(o, i));
    if (op) { tokens.push({ kind: "op", text: op, position: start }); i += op.length; continue; }
    if (/[A-Za-z_]/.test(ch)) {
      let j = i + 1;
      while (j < source.length && /[A-Za-z0-9_]/.test(source[j])) j++;
      const word = source.slice(i, j);
      const upper = word.toUpperCase();
      if (upper === "AND") tokens.push({ kind: "and", text: word, position: start });
      else if (upper === "OR") tokens.push({ kind: "or", text: word, position: start });
      else if (upper === "NOT") tokens.push({ kind: "not", text: word, position: start });
      else if (upper === "TRUE" || upper === "FALSE")
        tokens.push({ kind: "boolean", text: word, value: upper === "TRUE", position: start });
      else tokens.push({ kind: "ident", text: word, position: start });
      i = j; continue;
    }
    throw new ParseError(`Unexpected character "${ch}"`, start);
  }
  tokens.push({ kind: "eof", text: "", position: source.length });
  return tokens;
}

/* ---------------------------------- parser --------------------------------- */

class Parser {
  private pos = 0;
  constructor(private tokens: Token[]) {}
  private peek(): Token { return this.tokens[this.pos]; }
  private next(): Token { return this.tokens[this.pos++]; }
  private expect(kind: TokenKind, what: string): Token {
    const t = this.peek();
    if (t.kind !== kind) throw new ParseError(`Expected ${what} but found "${t.text || "end of expression"}"`, t.position);
    return this.next();
  }

  parse(): AstNode {
    const node = this.parseOr();
    const t = this.peek();
    if (t.kind !== "eof") throw new ParseError(`Unexpected token "${t.text}" after expression`, t.position);
    return node;
  }
  private parseOr(): AstNode {
    let left = this.parseAnd();
    while (this.peek().kind === "or") {
      const op = this.next();
      left = { kind: "or", left, right: this.parseAnd(), position: op.position };
    }
    return left;
  }
  private parseAnd(): AstNode {
    let left = this.parseNot();
    while (this.peek().kind === "and") {
      const op = this.next();
      left = { kind: "and", left, right: this.parseNot(), position: op.position };
    }
    return left;
  }
  private parseNot(): AstNode {
    if (this.peek().kind === "not") {
      const op = this.next();
      return { kind: "not", operand: this.parseNot(), position: op.position };
    }
    return this.parseComparison();
  }
  private parseComparison(): AstNode {
    const left = this.parsePrimary();
    if (this.peek().kind === "op") {
      const op = this.next();
      const right = this.parsePrimary();
      return { kind: "comparison", op: op.text as ComparisonOp, left, right, position: op.position };
    }
    return left;
  }
  private parsePrimary(): AstNode {
    const t = this.next();
    switch (t.kind) {
      case "lparen": {
        const inner = this.parseOr();
        this.expect("rparen", '")"');
        return inner;
      }
      case "number": case "string": case "boolean":
        return { kind: "literal", value: t.value as string | number | boolean, position: t.position };
      case "ident":
        return { kind: "field", name: t.text, position: t.position };
      default:
        throw new ParseError(`Expected a value, field name or "(" but found "${t.text || "end of expression"}"`, t.position);
    }
  }
}

export function parseExpression(source: string): AstNode {
  if (!source.trim()) throw new ParseError("Expression is empty", 0);
  return new Parser(tokenize(source)).parse();
}

/** All field names referenced by an AST (dependency extraction). */
export function collectFields(node: AstNode, into = new Set<string>()): Set<string> {
  switch (node.kind) {
    case "field": into.add(node.name); break;
    case "comparison": case "and": case "or":
      collectFields(node.left, into); collectFields(node.right, into); break;
    case "not": collectFields(node.operand, into); break;
    case "literal": break;
  }
  return into;
}

/* ------------------------------- type checker ------------------------------ */

export type FieldType = "string" | "number" | "boolean";
export interface TypeErrorItem { message: string; position: number }

function typeOf(node: AstNode, fields: Record<string, FieldType>, errors: TypeErrorItem[]): FieldType | "unknown" {
  switch (node.kind) {
    case "literal": return typeof node.value as FieldType;
    case "field": {
      const t = Object.prototype.hasOwnProperty.call(fields, node.name) ? fields[node.name] : undefined;
      if (!t) { errors.push({ message: `Unknown field "${node.name}"`, position: node.position }); return "unknown"; }
      return t;
    }
    case "comparison": {
      const l = typeOf(node.left, fields, errors);
      const r = typeOf(node.right, fields, errors);
      if (l !== "unknown" && r !== "unknown" && l !== r)
        errors.push({ message: `Cannot compare ${l} with ${r} using "${node.op}"`, position: node.position });
      if ((node.op === ">" || node.op === ">=" || node.op === "<" || node.op === "<=") && (l === "boolean" || r === "boolean"))
        errors.push({ message: `Operator "${node.op}" does not apply to booleans`, position: node.position });
      return "boolean";
    }
    case "and": case "or": {
      for (const side of [node.left, node.right]) {
        const t = typeOf(side, fields, errors);
        if (t !== "boolean" && t !== "unknown")
          errors.push({ message: `"${node.kind.toUpperCase()}" needs boolean operands, got ${t}`, position: side.position });
      }
      return "boolean";
    }
    case "not": {
      const t = typeOf(node.operand, fields, errors);
      if (t !== "boolean" && t !== "unknown")
        errors.push({ message: `"NOT" needs a boolean operand, got ${t}`, position: node.operand.position });
      return "boolean";
    }
  }
}

/** Validate an AST against known field types. Returns [] when valid. */
export function typeCheck(node: AstNode, fields: Record<string, FieldType>): TypeErrorItem[] {
  const errors: TypeErrorItem[] = [];
  const result = typeOf(node, fields, errors);
  if (result !== "boolean" && result !== "unknown")
    errors.push({ message: `A rule must evaluate to true/false, this evaluates to ${result}`, position: node.position });
  return errors;
}

/* -------------------------------- evaluator -------------------------------- */

export type TraceStatus = "TRUE" | "FALSE" | "NOT_EVALUATED";
export interface TraceNode {
  /** Human-readable rendering of this sub-expression. */
  label: string;
  status: TraceStatus;
  children: TraceNode[];
}
export interface EvaluationResult { value: boolean; trace: TraceNode }

export function renderAst(node: AstNode): string {
  switch (node.kind) {
    case "literal": return typeof node.value === "string" ? `"${node.value}"` : String(node.value);
    case "field": return node.name;
    case "comparison": return `${renderAst(node.left)} ${node.op} ${renderAst(node.right)}`;
    case "and": return `(${renderAst(node.left)} AND ${renderAst(node.right)})`;
    case "or": return `(${renderAst(node.left)} OR ${renderAst(node.right)})`;
    case "not": return `(NOT ${renderAst(node.operand)})`;
  }
}

function notEvaluated(node: AstNode): TraceNode {
  const children: TraceNode[] =
    node.kind === "and" || node.kind === "or" || node.kind === "comparison"
      ? [notEvaluated(node.left), notEvaluated(node.right)]
      : node.kind === "not" ? [notEvaluated(node.operand)] : [];
  return { label: renderAst(node), status: "NOT_EVALUATED", children };
}

function truthy(v: AnswerValue): boolean {
  return v !== undefined && v !== null && v !== "" && v !== false && v !== 0 &&
    !(Array.isArray(v) && v.length === 0);
}

/** Coerce numeric-looking strings so `age >= 18` works when age arrived as "21". */
function coerce(a: AnswerValue, b: AnswerValue): [AnswerValue, AnswerValue] {
  const num = (v: AnswerValue) =>
    typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v)) ? Number(v) : v;
  if (typeof a === "number" || typeof b === "number") return [num(a), num(b)];
  return [a, b];
}

function compare(op: ComparisonOp, rawL: AnswerValue, rawR: AnswerValue): boolean {
  // A comparison against an unanswered question is false (except !=, also false:
  // "not answered" must not silently satisfy a branch condition).
  if (rawL === undefined || rawL === null || rawL === "" ||
      rawR === undefined || rawR === null || rawR === "") return false;
  const [l, r] = coerce(rawL, rawR);
  switch (op) {
    case "==": return Array.isArray(l) ? l.includes(String(r)) : l === r;
    case "!=": return Array.isArray(l) ? !l.includes(String(r)) : l !== r;
    case ">": return (l as number) > (r as number);
    case ">=": return (l as number) >= (r as number);
    case "<": return (l as number) < (r as number);
    case "<=": return (l as number) <= (r as number);
  }
}

function evalNode(node: AstNode, answers: Answers): { value: AnswerValue; trace: TraceNode } {
  switch (node.kind) {
    case "literal":
      return { value: node.value, trace: { label: renderAst(node), status: truthy(node.value) ? "TRUE" : "FALSE", children: [] } };
    case "field": {
      const v = answers[node.name];
      return { value: v, trace: { label: node.name, status: truthy(v) ? "TRUE" : "FALSE", children: [] } };
    }
    case "comparison": {
      const l = evalNode(node.left, answers);
      const r = evalNode(node.right, answers);
      const value = compare(node.op, l.value, r.value);
      return { value, trace: { label: renderAst(node), status: value ? "TRUE" : "FALSE", children: [l.trace, r.trace] } };
    }
    case "and": {
      const l = evalNode(node.left, answers);
      if (!truthy(l.value)) // short-circuit: right side is never evaluated
        return { value: false, trace: { label: renderAst(node), status: "FALSE", children: [l.trace, notEvaluated(node.right)] } };
      const r = evalNode(node.right, answers);
      const value = truthy(r.value);
      return { value, trace: { label: renderAst(node), status: value ? "TRUE" : "FALSE", children: [l.trace, r.trace] } };
    }
    case "or": {
      const l = evalNode(node.left, answers);
      if (truthy(l.value)) // short-circuit
        return { value: true, trace: { label: renderAst(node), status: "TRUE", children: [l.trace, notEvaluated(node.right)] } };
      const r = evalNode(node.right, answers);
      const value = truthy(r.value);
      return { value, trace: { label: renderAst(node), status: value ? "TRUE" : "FALSE", children: [l.trace, r.trace] } };
    }
    case "not": {
      const inner = evalNode(node.operand, answers);
      const value = !truthy(inner.value);
      return { value, trace: { label: renderAst(node), status: value ? "TRUE" : "FALSE", children: [inner.trace] } };
    }
  }
}

/** Evaluate a parsed rule against answers, returning value + full trace. */
export function evaluate(node: AstNode, answers: Answers): EvaluationResult {
  const { value, trace } = evalNode(node, answers);
  return { value: truthy(value), trace };
}

/** Convenience: parse + evaluate in one call. Throws ParseError on bad syntax. */
export function evaluateExpression(source: string, answers: Answers): EvaluationResult {
  return evaluate(parseExpression(source), answers);
}
