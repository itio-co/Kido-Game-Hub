import { parse as parseYaml } from "yaml";

/**
 * Data Schema (JSON Schema subset) parser & validator — pure TypeScript, framework-agnostic.
 *
 * Kido UI keeps three layers cleanly separated (JSON-Forms-style trio):
 *   1. UI Schema   (schema: kido-ui/0.1)   — layout, components, bindings, dependsOn
 *   2. Data        (plain object)         — the runtime data bound by the UI Schema
 *   3. Data Schema (JSON Schema subset)   — shape, required fields, enums, ranges, formats of Data
 */

export type KidoDataSchemaType = "object" | "array" | "string" | "number" | "integer" | "boolean" | "null";

export interface KidoDataSchema {
  /** Optional Kido marker, e.g. "kido-data/0.1". Ignored by validation. */
  schema?: string;
  $id?: string;
  type?: KidoDataSchemaType | KidoDataSchemaType[];
  title?: string;
  description?: string;
  properties?: Record<string, KidoDataSchema>;
  required?: string[];
  additionalProperties?: boolean | KidoDataSchema;
  items?: KidoDataSchema;
  enum?: unknown[];
  const?: unknown;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  pattern?: string;
  format?: "email" | "uri" | "url" | "date" | "date-time" | "time" | (string & {});
  default?: unknown;
}

export interface KidoDataValidationError {
  /** Dot/bracket path into Data, e.g. "profile.email" or "users[2].role". Empty string = root. */
  path: string;
  message: string;
  /** Keyword that failed, e.g. "required", "type", "enum", "format". */
  keyword: string;
}

export interface KidoDataValidationResult {
  valid: boolean;
  errors: KidoDataValidationError[];
}

export class KidoDataSchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "KidoDataSchemaError";
  }
}

const VALID_TYPES = new Set(["object", "array", "string", "number", "integer", "boolean", "null"]);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function checkDataSchemaShape(node: unknown, path: string): void {
  if (!isRecord(node)) {
    throw new KidoDataSchemaError(`Data Schema at "${path || "$"}" must be an object`);
  }
  if (node.type !== undefined) {
    const list = Array.isArray(node.type) ? node.type : [node.type];
    for (const t of list) {
      if (typeof t !== "string" || !VALID_TYPES.has(t)) {
        throw new KidoDataSchemaError(`Data Schema at "${path || "$"}" has invalid type "${String(t)}"`);
      }
    }
  }
  if (node.required !== undefined && (!Array.isArray(node.required) || node.required.some((r) => typeof r !== "string"))) {
    throw new KidoDataSchemaError(`Data Schema at "${path || "$"}": required must be an array of strings`);
  }
  if (node.enum !== undefined && !Array.isArray(node.enum)) {
    throw new KidoDataSchemaError(`Data Schema at "${path || "$"}": enum must be an array`);
  }
  if (node.properties !== undefined) {
    if (!isRecord(node.properties)) {
      throw new KidoDataSchemaError(`Data Schema at "${path || "$"}": properties must be an object`);
    }
    for (const [k, v] of Object.entries(node.properties)) {
      checkDataSchemaShape(v, path ? `${path}.${k}` : k);
    }
  }
  if (node.items !== undefined) checkDataSchemaShape(node.items, `${path}[]`);
}

/** Parse a YAML/JSON string (or already-parsed object) into a validated KidoDataSchema. */
export function parseKidoDataSchema(input: string | KidoDataSchema): KidoDataSchema {
  const raw: unknown = typeof input === "string" ? parseYaml(input) : input;
  checkDataSchemaShape(raw, "");
  return raw as KidoDataSchema;
}

/** Parse a YAML/JSON string (or already-parsed object) into a Data object. */
export function parseKidoData(input: string | Record<string, unknown>): Record<string, unknown> {
  const raw: unknown = typeof input === "string" ? parseYaml(input) : input;
  if (raw === null || raw === undefined) return {};
  if (!isRecord(raw)) {
    throw new KidoDataSchemaError("Kido UI Data must be a mapping/object at the top level");
  }
  return raw;
}

function typeOf(v: unknown): KidoDataSchemaType {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  const t = typeof v;
  if (t === "number") return Number.isInteger(v) ? "integer" : "number";
  if (t === "string" || t === "boolean") return t;
  if (t === "object") return "object";
  return "null";
}

function matchesType(v: unknown, t: KidoDataSchemaType): boolean {
  const actual = typeOf(v);
  if (t === "number") return actual === "number" || actual === "integer";
  return actual === t;
}

function joinPath(base: string, key: string): string {
  return base ? `${base}.${key}` : key;
}

const FORMAT_CHECKS: Record<string, { re: RegExp; label: string }> = {
  email: { re: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, label: "a valid email address" },
  uri: { re: /^[a-zA-Z][a-zA-Z0-9+.-]*:\S+$/, label: "a valid URI" },
  url: { re: /^https?:\/\/\S+$/i, label: "a valid URL" },
  date: { re: /^\d{4}-\d{2}-\d{2}$/, label: "a date (YYYY-MM-DD)" },
  "date-time": { re: /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/, label: "a date-time" },
  time: { re: /^\d{2}:\d{2}(:\d{2})?$/, label: "a time (HH:MM)" },
};

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
  }
  if (isRecord(a) && isRecord(b)) {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => k in b && deepEqual(a[k], b[k]));
  }
  return false;
}

function validateNode(value: unknown, schema: KidoDataSchema, path: string, errors: KidoDataValidationError[]): void {
  const label = schema.title ? `"${schema.title}"` : path ? `"${path}"` : "value";

  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => matchesType(value, t))) {
      errors.push({
        path,
        keyword: "type",
        message: `${label} must be ${types.join(" or ")}, got ${typeOf(value)}`,
      });
      return;
    }
  }

  if (schema.enum !== undefined && !schema.enum.some((e) => deepEqual(e, value))) {
    errors.push({
      path,
      keyword: "enum",
      message: `${label} must be one of: ${schema.enum.map((e) => JSON.stringify(e)).join(", ")}`,
    });
  }

  if ("const" in schema && !deepEqual(schema.const, value)) {
    errors.push({ path, keyword: "const", message: `${label} must equal ${JSON.stringify(schema.const)}` });
  }

  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      errors.push({ path, keyword: "minLength", message: `${label} must be at least ${schema.minLength} characters` });
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      errors.push({ path, keyword: "maxLength", message: `${label} must be at most ${schema.maxLength} characters` });
    }
    if (schema.pattern !== undefined) {
      try {
        if (!new RegExp(schema.pattern).test(value)) {
          errors.push({ path, keyword: "pattern", message: `${label} does not match /${schema.pattern}/` });
        }
      } catch {
        errors.push({ path, keyword: "pattern", message: `Invalid pattern "${schema.pattern}" in Data Schema` });
      }
    }
    if (schema.format !== undefined && FORMAT_CHECKS[schema.format]) {
      const f = FORMAT_CHECKS[schema.format];
      if (!f.re.test(value)) {
        errors.push({ path, keyword: "format", message: `${label} must be ${f.label}` });
      }
    }
  }

  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) {
      errors.push({ path, keyword: "minimum", message: `${label} must be >= ${schema.minimum}` });
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      errors.push({ path, keyword: "maximum", message: `${label} must be <= ${schema.maximum}` });
    }
  }

  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      errors.push({ path, keyword: "minItems", message: `${label} must have at least ${schema.minItems} items` });
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      errors.push({ path, keyword: "maxItems", message: `${label} must have at most ${schema.maxItems} items` });
    }
    if (schema.items) {
      value.forEach((item, i) => validateNode(item, schema.items as KidoDataSchema, `${path}[${i}]`, errors));
    }
  }

  if (isRecord(value)) {
    for (const key of schema.required ?? []) {
      if (!(key in value) || value[key] === undefined || value[key] === null || value[key] === "") {
        errors.push({ path: joinPath(path, key), keyword: "required", message: `"${key}" is required` });
      }
    }
    if (schema.properties) {
      for (const [key, sub] of Object.entries(schema.properties)) {
        if (key in value && value[key] !== undefined) {
          validateNode(value[key], sub, joinPath(path, key), errors);
        }
      }
    }
    if (schema.additionalProperties === false && schema.properties) {
      for (const key of Object.keys(value)) {
        if (!(key in schema.properties)) {
          errors.push({ path: joinPath(path, key), keyword: "additionalProperties", message: `Unexpected property "${key}"` });
        }
      }
    } else if (isRecord(schema.additionalProperties)) {
      for (const key of Object.keys(value)) {
        if (!schema.properties || !(key in schema.properties)) {
          validateNode(value[key], schema.additionalProperties as KidoDataSchema, joinPath(path, key), errors);
        }
      }
    }
  }
}

/** Validate live Data against a Data Schema. Returns all errors (never throws on invalid data). */
export function validateKidoData(data: unknown, schema: KidoDataSchema | undefined): KidoDataValidationResult {
  if (!schema) return { valid: true, errors: [] };
  const errors: KidoDataValidationError[] = [];
  validateNode(data, schema, "", errors);
  return { valid: errors.length === 0, errors };
}
