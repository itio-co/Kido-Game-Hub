import { DEFAULT_BREAKPOINT, type DockConfig, type DockPanelId, type DockSide } from './types.ts';

/**
 * Minimal YAML subset: mappings, sequences, scalars (string / number / boolean).
 * Good enough for dock manifests. Not a general YAML library.
 */
export function parseDockYaml(source: string): unknown {
  const lines = source.replace(/\t/g, '  ').split(/\r?\n/);
  type Frame = { indent: number; value: unknown; parent: Record<string, unknown> | unknown[] | null; key: string | number | null };
  const root: Record<string, unknown> = {};
  const stack: Frame[] = [{ indent: -1, value: root, parent: null, key: null }];

  function current(): Frame {
    return stack[stack.length - 1]!;
  }

  function popTo(indent: number): Frame {
    while (stack.length > 1 && current().indent >= indent) stack.pop();
    return current();
  }

  function setOn(parent: Record<string, unknown> | unknown[], key: string | number | null, value: unknown): void {
    if (Array.isArray(parent)) parent.push(value);
    else if (key != null) parent[key] = value;
  }

  function convertToArray(frame: Frame): unknown[] {
    if (Array.isArray(frame.value)) return frame.value;
    const arr: unknown[] = [];
    if (frame.parent && frame.key != null) {
      if (Array.isArray(frame.parent)) frame.parent[frame.key as number] = arr;
      else frame.parent[frame.key] = arr;
    }
    frame.value = arr;
    return arr;
  }

  for (const raw of lines) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    const indent = raw.length - raw.trimStart().length;
    const trimmed = raw.trim();
    const parentFrame = popTo(indent);

    if (trimmed.startsWith('- ')) {
      const container = convertToArray(parentFrame);
      const rest = trimmed.slice(2);
      if (rest.includes(':') && !startsQuoted(rest)) {
        const { key, value, empty } = splitPair(rest);
        const obj: Record<string, unknown> = {};
        if (!empty) obj[key] = value;
        else obj[key] = {};
        container.push(obj);
        stack.push({ indent, value: obj, parent: container, key: container.length - 1 });
        if (empty) {
          // ` - key:` with nested map; leave obj as current for following keys at deeper indent... 
          // actually following keys are siblings of `key` on the same item, at indent > dash.
        }
      } else {
        container.push(parseScalar(rest));
      }
      continue;
    }

    const { key, value, empty } = splitPair(trimmed);
    if (!isRecord(parentFrame.value)) {
      // list item body: keys belong to the object created by `- key:`
      continue;
    }
    if (empty) {
      const child: Record<string, unknown> = {};
      parentFrame.value[key] = child;
      stack.push({ indent, value: child, parent: parentFrame.value, key });
    } else {
      parentFrame.value[key] = value;
    }
  }
  return root;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function startsQuoted(text: string): boolean {
  return text.startsWith('"') || text.startsWith("'");
}

function splitPair(text: string): { key: string; value: unknown; empty: boolean } {
  const idx = text.indexOf(':');
  const key = text.slice(0, idx).trim();
  const rest = text.slice(idx + 1).trim();
  if (!rest) return { key, value: undefined, empty: true };
  return { key, value: parseScalar(rest), empty: false };
}

function parseScalar(text: string): unknown {
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
    return text.slice(1, -1);
  }
  if (text === 'true') return true;
  if (text === 'false') return false;
  if (text === 'null') return null;
  if (/^-?\d+(\.\d+)?$/.test(text)) return Number(text);
  return text;
}

export function dockConfigFromUnknown(raw: unknown): DockConfig {
  const rec = isRecord(raw) ? raw : {};
  const bp = isRecord(rec.breakpoint) ? rec.breakpoint : {};
  const panelsRaw = Array.isArray(rec.panels) ? rec.panels : [];
  const panels: DockConfig['panels'] = [];
  for (const item of panelsRaw) {
    if (!isRecord(item)) continue;
    const id = item.id;
    if (id !== 'map' && id !== 'helper' && id !== 'notebook' && id !== 'bag') continue;
    const side: DockSide = item.side === 'right' ? 'right' : 'left';
    panels.push({
      id: id as DockPanelId,
      side,
      order: typeof item.order === 'number' ? item.order : panels.length,
      pinned: item.pinned !== false,
    });
  }
  return {
    screen: typeof rec.screen === 'string' ? rec.screen : 'event',
    breakpoint: {
      minWidth: typeof bp.minWidth === 'number' ? bp.minWidth : DEFAULT_BREAKPOINT.minWidth,
      minAspect: typeof bp.minAspect === 'number' ? bp.minAspect : DEFAULT_BREAKPOINT.minAspect,
    },
    panels,
  };
}

export function parseDockConfigYaml(source: string): DockConfig {
  return dockConfigFromUnknown(parseDockYaml(source));
}
