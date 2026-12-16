/**
 * YAML loading for case design files (nes-case/0.1, nes-minigame/0.1), on the standard `yaml` package (eemeli/yaml).
 * Thin wrapper so callers depend on one small function. A script-wrapped variant ("yamlp", YAML inside a JS call,
 * like JSONP) could be added later as a separate unwrap step in front of parseYaml; nothing here assumes plain text beyond that.
 */
import { parse, YAMLParseError } from 'yaml';

export class YamlError extends Error {
  line: number;
  constructor(message: string, line: number) {
    super(message);
    this.line = line;
  }
}

/** Parse one YAML document. Throws YamlError (with the 1-based line) on a syntax error. An empty document gives null. */
export function parseYaml(source: string): unknown {
  try {
    return parse(source.replace(/^\uFEFF/, ''), { uniqueKeys: true }) ?? null;
  } catch (e) {
    if (e instanceof YAMLParseError) throw new YamlError(`YAML line ${e.linePos?.[0]?.line ?? 0}: ${e.message.split('\n')[0]}`, e.linePos?.[0]?.line ?? 0);
    throw e;
  }
}
