import { parse as parseYaml } from "yaml";
import type {
  KidoDensity,
  KidoDependsOnCondition,
  KidoDependsOnRule,
  KidoSchemaDocument,
  KidoSchemaNode,
} from "./types.js";
import type { KidoComponentRegistry } from "./registry.js";

export interface KidoSchemaValidationIssue {
  path: string;
  message: string;
}

export interface KidoSchemaValidationResult {
  valid: boolean;
  issues: KidoSchemaValidationIssue[];
}

export class KidoSchemaError extends Error {
  readonly issues: KidoSchemaValidationIssue[];

  constructor(message: string, issues: KidoSchemaValidationIssue[]) {
    super(message);
    this.name = "KidoSchemaError";
    this.issues = issues;
  }
}

const VALID_DENSITIES: ReadonlySet<string> = new Set<KidoDensity>(["compact", "comfortable"]);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function validateCondition(
  cond: unknown,
  path: string,
  issues: KidoSchemaValidationIssue[]
): void {
  if (!isRecord(cond)) {
    issues.push({ path, message: "dependsOn condition must be an object" });
    return;
  }
  if (typeof cond.path !== "string" || cond.path.trim() === "") {
    issues.push({ path: `${path}.path`, message: "dependsOn condition requires a non-empty string path" });
  }
  const hasOp =
    "equals" in cond ||
    "notEquals" in cond ||
    "in" in cond ||
    "notIn" in cond ||
    "truthy" in cond ||
    "falsy" in cond;
  if (!hasOp) {
    issues.push({
      path,
      message: "dependsOn condition must specify at least one operator (equals, notEquals, in, notIn, truthy, falsy)",
    });
  }
}

function validateDependsOn(
  rule: unknown,
  path: string,
  issues: KidoSchemaValidationIssue[]
): void {
  if (!isRecord(rule)) {
    issues.push({ path, message: "dependsOn must be an object" });
    return;
  }
  const typed = rule as KidoDependsOnRule;
  if (typed.match !== undefined && typed.match !== "all" && typed.match !== "any") {
    issues.push({ path: `${path}.match`, message: 'dependsOn.match must be "all" or "any"' });
  }
  const checkClause = (clause: KidoDependsOnCondition | KidoDependsOnCondition[] | undefined, name: string) => {
    if (clause === undefined) return;
    if (Array.isArray(clause)) {
      clause.forEach((c, i) => validateCondition(c, `${path}.${name}[${i}]`, issues));
    } else {
      validateCondition(clause, `${path}.${name}`, issues);
    }
  };
  checkClause(typed.visibleWhen, "visibleWhen");
  checkClause(typed.enabledWhen, "enabledWhen");
}

function validateNode(
  node: unknown,
  path: string,
  seenIds: Set<string>,
  issues: KidoSchemaValidationIssue[],
  registry?: KidoComponentRegistry
): void {
  if (!isRecord(node)) {
    issues.push({ path, message: "Node must be an object" });
    return;
  }
  if (typeof node.id !== "string" || node.id.trim() === "") {
    issues.push({ path: `${path}.id`, message: "Node requires a non-empty string id" });
  } else if (seenIds.has(node.id)) {
    issues.push({ path: `${path}.id`, message: `Duplicate node id "${node.id}"` });
  } else {
    seenIds.add(node.id);
  }

  const comp = node["ui:component"];
  if (typeof comp !== "string" || comp.trim() === "") {
    issues.push({
      path: `${path}.ui:component`,
      message: 'Node requires a non-empty string "ui:component"',
    });
  } else if (registry && !registry.has(comp)) {
    issues.push({
      path: `${path}.ui:component`,
      message: `Unknown component "${comp}" (not registered in KidoComponentRegistry)`,
    });
  }

  if (node.bind !== undefined && (typeof node.bind !== "string" || node.bind.trim() === "")) {
    issues.push({ path: `${path}.bind`, message: "bind must be a non-empty string path" });
  }

  if (node.density !== undefined && (typeof node.density !== "string" || !VALID_DENSITIES.has(node.density))) {
    issues.push({ path: `${path}.density`, message: 'density must be "compact" or "comfortable"' });
  }

  if (node.props !== undefined && !isRecord(node.props)) {
    issues.push({ path: `${path}.props`, message: "props must be a plain object" });
  }

  if (node.dependsOn !== undefined) {
    validateDependsOn(node.dependsOn, `${path}.dependsOn`, issues);
  }

  if (node.children !== undefined) {
    if (!Array.isArray(node.children)) {
      issues.push({ path: `${path}.children`, message: "children must be an array" });
    } else {
      node.children.forEach((child, index) => {
        validateNode(child, `${path}.children[${index}]`, seenIds, issues, registry);
      });
    }
  }
}

export function validateKidoSchema(
  doc: unknown,
  registry?: KidoComponentRegistry
): KidoSchemaValidationResult {
  const issues: KidoSchemaValidationIssue[] = [];
  if (!isRecord(doc)) {
    issues.push({ path: "$", message: "Schema document must be an object" });
    return { valid: false, issues };
  }

  if (doc.schema !== "kido-ui/0.1") {
    issues.push({
      path: "$.schema",
      message: `Unsupported schema version "${String(doc.schema)}"; expected "kido-ui/0.1"`,
    });
  }

  if (typeof doc.id !== "string" || doc.id.trim() === "") {
    issues.push({ path: "$.id", message: "Document requires a non-empty string id" });
  }

  if (doc.density !== undefined && (typeof doc.density !== "string" || !VALID_DENSITIES.has(doc.density))) {
    issues.push({ path: "$.density", message: 'Document density must be "compact" or "comfortable"' });
  }

  if (doc.state !== undefined && !isRecord(doc.state)) {
    issues.push({ path: "$.state", message: "Document state must be a plain object" });
  }

  if (!doc.root) {
    issues.push({ path: "$.root", message: "Document requires a root node" });
  } else {
    validateNode(doc.root, "$.root", new Set<string>(), issues, registry);
  }

  return { valid: issues.length === 0, issues };
}

/**
 * Parse a YAML string (or pre-parsed JS object) into a validated KidoSchemaDocument.
 */
export function parseKidoSchema(
  input: string | KidoSchemaDocument,
  registry?: KidoComponentRegistry
): KidoSchemaDocument {
  let raw: unknown;
  if (typeof input === "string") {
    raw = parseYaml(input);
  } else {
    raw = input;
  }

  const result = validateKidoSchema(raw, registry);
  if (!result.valid) {
    const summary = result.issues.map((i) => `${i.path}: ${i.message}`).join("; ");
    throw new KidoSchemaError(`Invalid Kido UI schema: ${summary}`, result.issues);
  }

  return raw as KidoSchemaDocument;
}

export function findNodeById(root: KidoSchemaNode, id: string): KidoSchemaNode | undefined {
  if (root.id === id) return root;
  if (!root.children) return undefined;
  for (const child of root.children) {
    const found = findNodeById(child, id);
    if (found) return found;
  }
  return undefined;
}
