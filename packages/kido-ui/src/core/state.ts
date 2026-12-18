import type { KidoDependsOnCondition, KidoDependsOnRule } from "./types.js";

/**
 * Read a nested value by dot-separated path (e.g. "user.profile.role").
 */
export function getByPath(obj: Record<string, unknown>, path: string): unknown {
  if (!path) return undefined;
  const parts = path.split(".");
  let current: unknown = obj;
  for (const part of parts) {
    if (current === null || current === undefined || typeof current !== "object") {
      return undefined;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

/**
 * Immutably set a nested value by dot-separated path.
 * Returns a new root object with structural sharing along untouched branches.
 */
export function setByPath(
  obj: Record<string, unknown>,
  path: string,
  value: unknown
): Record<string, unknown> {
  if (!path) return obj;
  const parts = path.split(".");
  const [head, ...rest] = parts;
  if (rest.length === 0) {
    return { ...obj, [head]: value };
  }
  const nextObj = obj[head];
  const childRecord: Record<string, unknown> =
    typeof nextObj === "object" && nextObj !== null && !Array.isArray(nextObj)
      ? (nextObj as Record<string, unknown>)
      : {};
  return {
    ...obj,
    [head]: setByPath(childRecord, rest.join("."), value),
  };
}

export function evaluateCondition(
  state: Record<string, unknown>,
  condition: KidoDependsOnCondition
): boolean {
  const actual = getByPath(state, condition.path);

  if ("equals" in condition && actual !== condition.equals) {
    return false;
  }
  if ("notEquals" in condition && actual === condition.notEquals) {
    return false;
  }
  if (condition.in !== undefined && !condition.in.includes(actual)) {
    return false;
  }
  if (condition.notIn !== undefined && condition.notIn.includes(actual)) {
    return false;
  }
  if (condition.truthy === true && !actual) {
    return false;
  }
  if (condition.falsy === true && Boolean(actual)) {
    return false;
  }
  return true;
}

function evaluateClause(
  state: Record<string, unknown>,
  clause: KidoDependsOnCondition | KidoDependsOnCondition[] | undefined,
  match: "all" | "any"
): boolean {
  if (!clause) return true;
  const list = Array.isArray(clause) ? clause : [clause];
  if (list.length === 0) return true;
  return match === "any"
    ? list.some((c) => evaluateCondition(state, c))
    : list.every((c) => evaluateCondition(state, c));
}

export function evaluateDependsOn(
  state: Record<string, unknown>,
  rule?: KidoDependsOnRule
): { visible: boolean; enabled: boolean } {
  if (!rule) {
    return { visible: true, enabled: true };
  }
  const match = rule.match ?? "all";
  return {
    visible: evaluateClause(state, rule.visibleWhen, match),
    enabled: evaluateClause(state, rule.enabledWhen, match),
  };
}

export function cloneState(state: Record<string, unknown>): Record<string, unknown> {
  return structuredClone(state);
}
