/**
 * Small YAML reader for the case authoring format (nes-case/0.1). Pure, no dependency.
 * Supported: block mappings, block sequences (including "- key: value" items), nested blocks,
 * plain / single-quoted / double-quoted scalars, numbers, true/false/null, empty flow "[]" and "{}",
 * "#" comments, "---" document start.
 * Not supported (rejected with an error, never silently misread): block scalars (| >), anchors, aliases,
 * tags, non-empty flow collections, multi-line plain scalars, tabs for indentation.
 */
export class YamlError extends Error {
  line: number;
  constructor(message: string, line: number) {
    super(`YAML line ${line}: ${message}`);
    this.line = line;
  }
}

type Line = { indent: number; text: string; no: number };

function stripComment(s: string): string {
  let q: string | null = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (q) {
      if (q === '"' && c === '\\') i++;
      else if (c === q) q = null;
    } else if ((c === '"' || c === "'") && (i === 0 || /[\s:\-\[,]/.test(s[i - 1]!))) q = c;
    else if (c === '#' && (i === 0 || /\s/.test(s[i - 1]!))) return s.slice(0, i);
  }
  return s;
}

function unquote(raw: string, no: number): string {
  const q = raw[0]!;
  let out = '';
  for (let i = 1; i < raw.length; i++) {
    const c = raw[i]!;
    if (q === "'" ) {
      if (c === "'") {
        if (raw[i + 1] === "'") { out += "'"; i++; }
        else {
          if (raw.slice(i + 1).trim() !== '') throw new YamlError('unexpected text after quoted string', no);
          return out;
        }
      } else out += c;
    } else {
      if (c === '\\') {
        const n = raw[++i];
        out += n === 'n' ? '\n' : n === 't' ? '\t' : n === '"' ? '"' : n === '\\' ? '\\' : (() => { throw new YamlError('unsupported escape', no); })();
      } else if (c === '"') {
        if (raw.slice(i + 1).trim() !== '') throw new YamlError('unexpected text after quoted string', no);
        return out;
      } else out += c;
    }
  }
  throw new YamlError('unterminated quoted string', no);
}

export function parseScalar(raw: string, no: number): unknown {
  const s = raw.trim();
  if (s === '') return null;
  if (s[0] === '"' || s[0] === "'") return unquote(s, no);
  if (s === '[]') return [];
  if (s === '{}') return {};
  if (s[0] === '[' || s[0] === '{') throw new YamlError('non-empty flow collections are not supported', no);
  if (s[0] === '|' || s[0] === '>') throw new YamlError('block scalars are not supported', no);
  if (s[0] === '&' || s[0] === '*' || s[0] === '!') throw new YamlError('anchors, aliases and tags are not supported', no);
  if (s === 'null' || s === '~') return null;
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (/^-?\d+$/.test(s)) return Number(s);
  if (/^-?(\d+\.\d*|\.\d+)$/.test(s)) return Number(s);
  return s;
}

/** Index of the ":" that ends a key, or -1. */
function keyColon(s: string): number {
  if (s[0] === '"' || s[0] === "'") {
    const q = s[0]!;
    let i = 1;
    for (; i < s.length; i++) {
      if (q === '"' && s[i] === '\\') i++;
      else if (s[i] === q) { if (q === "'" && s[i + 1] === "'") i++; else break; }
    }
    const rest = s.slice(i + 1);
    return /^\s*:(\s|$)/.test(rest) ? i + 1 + rest.indexOf(':') : -1;
  }
  for (let i = 0; i < s.length; i++) {
    if (s[i] === ':' && (i + 1 === s.length || /\s/.test(s[i + 1]!))) return i;
  }
  return -1;
}

function keyOf(s: string, no: number): string {
  const t = s.trim();
  if (t[0] === '"' || t[0] === "'") return unquote(t, no);
  return t;
}

export function parseYaml(source: string): unknown {
  const lines: Line[] = [];
  source.replace(/^\uFEFF/, '').split(/\r?\n/).forEach((raw, i) => {
    const no = i + 1;
    const lead = /^[ \t]*/.exec(raw)![0];
    if (lead.includes('\t')) throw new YamlError('tabs are not allowed for indentation', no);
    const text = stripComment(raw.slice(lead.length)).replace(/\s+$/, '');
    if (text === '' || text === '---' || text === '...') return;
    lines.push({ indent: lead.length, text, no });
  });
  let pos = 0;

  function block(indent: number): unknown {
    const first = lines[pos]!;
    return first.text === '-' || first.text.startsWith('- ') ? sequence(indent) : mapping(indent);
  }

  function sequence(indent: number): unknown[] {
    const arr: unknown[] = [];
    while (pos < lines.length && lines[pos]!.indent === indent && (lines[pos]!.text === '-' || lines[pos]!.text.startsWith('- '))) {
      const ln = lines[pos]!;
      const rest = ln.text.slice(1).replace(/^ /, '');
      pos++;
      if (rest === '') {
        arr.push(pos < lines.length && lines[pos]!.indent > indent ? block(lines[pos]!.indent) : null);
        continue;
      }
      const c = keyColon(rest);
      if (c >= 0 && rest[0] !== '"' ? true : c >= 0) {
        // "- key: value": an item that is a mapping; its keys start at the column of "key"
        const itemIndent = indent + (ln.text.length - rest.length);
        const obj: Record<string, unknown> = {};
        addPair(obj, rest, c, itemIndent, ln.no);
        while (pos < lines.length && lines[pos]!.indent === itemIndent && !(lines[pos]!.text === '-' || lines[pos]!.text.startsWith('- '))) {
          const k = lines[pos]!;
          const cc = keyColon(k.text);
          if (cc < 0) throw new YamlError('expected "key: value"', k.no);
          pos++;
          addPair(obj, k.text, cc, itemIndent, k.no);
        }
        if (pos < lines.length && lines[pos]!.indent > itemIndent) throw new YamlError('unexpected indentation', lines[pos]!.no);
        arr.push(obj);
      } else {
        arr.push(parseScalar(rest, ln.no));
      }
    }
    if (pos < lines.length && lines[pos]!.indent > indent) throw new YamlError('unexpected indentation', lines[pos]!.no);
    return arr;
  }

  function mapping(indent: number): Record<string, unknown> {
    const obj: Record<string, unknown> = {};
    while (pos < lines.length && lines[pos]!.indent === indent) {
      const ln = lines[pos]!;
      if (ln.text === '-' || ln.text.startsWith('- ')) break;
      const c = keyColon(ln.text);
      if (c < 0) throw new YamlError('expected "key: value"', ln.no);
      pos++;
      addPair(obj, ln.text, c, indent, ln.no);
    }
    if (pos < lines.length && lines[pos]!.indent > indent) throw new YamlError('unexpected indentation', lines[pos]!.no);
    return obj;
  }

  function addPair(obj: Record<string, unknown>, text: string, colon: number, indent: number, no: number): void {
    const key = keyOf(text.slice(0, colon), no);
    if (Object.prototype.hasOwnProperty.call(obj, key)) throw new YamlError(`duplicate key "${key}"`, no);
    const value = text.slice(colon + 1).trim();
    if (value !== '') { obj[key] = parseScalar(value, no); return; }
    const next = lines[pos];
    if (next && (next.indent > indent || (next.indent === indent && (next.text === '-' || next.text.startsWith('- '))))) {
      obj[key] = next.indent === indent ? sequence(indent) : block(next.indent);
    } else obj[key] = null;
  }

  if (lines.length === 0) return null;
  const out = block(lines[0]!.indent);
  if (pos < lines.length) throw new YamlError('unexpected indentation', lines[pos]!.no);
  return out;
}
