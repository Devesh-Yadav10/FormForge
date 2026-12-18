import { describe, expect, it } from "vitest";
import {
  evaluateExpression, parseExpression, typeCheck, ParseError,
} from "../src/expression.js";

describe("expression engine", () => {
  it("evaluates the headline example", () => {
    const src = '(age >= 18 AND country == "India") OR (experience > 3)';
    expect(evaluateExpression(src, { age: 21, country: "India", experience: 0 }).value).toBe(true);
    expect(evaluateExpression(src, { age: 16, country: "India", experience: 5 }).value).toBe(true);
    expect(evaluateExpression(src, { age: 16, country: "India", experience: 2 }).value).toBe(false);
  });

  it("respects AND-over-OR precedence and NOT", () => {
    expect(evaluateExpression("true OR false AND false", {}).value).toBe(true);
    expect(evaluateExpression("NOT (age < 18)", { age: 30 }).value).toBe(true);
  });

  it("supports all comparison operators and string/boolean literals", () => {
    expect(evaluateExpression("a != 1 AND a > 0 AND a <= 5", { a: 3 }).value).toBe(true);
    expect(evaluateExpression("has_experience == true", { has_experience: true }).value).toBe(true);
    expect(evaluateExpression("name == 'Ada'", { name: "Ada" }).value).toBe(true);
  });

  it("treats unanswered fields as false, never as a match", () => {
    expect(evaluateExpression("years > 3", {}).value).toBe(false);
    expect(evaluateExpression('country != "India"', {}).value).toBe(false);
  });

  it("short-circuits and marks skipped branches NOT_EVALUATED in the trace", () => {
    const { value, trace } = evaluateExpression("age >= 18 AND experience > 3", { age: 10, experience: 9 });
    expect(value).toBe(false);
    expect(trace.status).toBe("FALSE");
    expect(trace.children[0].status).toBe("FALSE");
    expect(trace.children[1].status).toBe("NOT_EVALUATED");

    const orResult = evaluateExpression("age >= 18 OR experience > 3", { age: 30 });
    expect(orResult.value).toBe(true);
    expect(orResult.trace.children[1].status).toBe("NOT_EVALUATED");
  });

  it("reports position-accurate parse errors", () => {
    try {
      parseExpression("age >=");
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ParseError);
      expect((err as ParseError).position).toBeGreaterThan(0);
    }
    expect(() => parseExpression("(age > 3")).toThrow(ParseError);
    expect(() => parseExpression("age >> 3")).toThrow(ParseError);
    expect(() => parseExpression("")).toThrow(ParseError);
  });

  it("type-checks against known fields", () => {
    const fields = { age: "number", country: "string" } as const;
    expect(typeCheck(parseExpression('age >= 18 AND country == "India"'), fields)).toEqual([]);
    expect(typeCheck(parseExpression('age == "old"'), fields)[0].message).toMatch(/Cannot compare/);
    expect(typeCheck(parseExpression("salary > 3"), fields)[0].message).toMatch(/Unknown field/);
    expect(typeCheck(parseExpression("age"), fields)[0].message).toMatch(/true\/false/);
  });
});
