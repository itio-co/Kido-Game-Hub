import { viewFile, type WorldIndex } from '../world/index.ts';
import { LONG_LINE_CHARS, type CaseDoc, type Line, type Page, type Step, type Text } from './schema.ts';

export const GEN_START = '<!-- generated:case.yaml -->';
export const GEN_END = '<!-- /generated:case.yaml -->';

const t = (v: Text | string | undefined): string => (v == null ? '' : typeof v === 'string' ? v : v.th);
const cell = (s: string): string => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
const mid = (id: string): string => 'n_' + id.replace(/[^a-zA-Z0-9_]/g, '_');
const stepLines = (s: Step): Line[] => [...(s.lines ?? []), ...((s.pages ?? []) as Page[]).flatMap((p) => p.lines ?? [])];

/** Markdown tables, a mermaid flow graph and a line-length report for a case. Deterministic. */
export function generateCaseMarkdown(doc: CaseDoc, world?: WorldIndex): string {
  const o: string[] = [];
  const steps = doc.steps ?? [];
  o.push(`### ${t(doc.case.title)} — generated from case.yaml`, '');
  o.push(`${steps.length} steps · ${(doc.edges ?? []).length} edges · ${(doc.rooms ?? []).length} rooms · ${(doc.minigames ?? []).length} minigames · twist: ${doc.twist ? 'yes' : 'none'}`, '');

  if (doc.questions?.length) {
    o.push('#### Case questions', '', '| id | question | solved by |', '|---|---|---|');
    for (const q of doc.questions) o.push(`| ${q.id} | ${cell(t(q.prompt))} | ${(q.solvedBy ?? (q.revealedBy ? [q.revealedBy] : [])).join(', ')} |`);
    o.push('');
  }

  o.push('#### Flow', '', '```mermaid', 'flowchart LR');
  for (const s of steps) o.push(`  ${mid(s.id)}["${cell(t(s.title)).replace(/"/g, "'")}${s.kind === 'minigame' ? ' (game)' : ''}"]`);
  for (const e of doc.edges ?? []) o.push(`  ${mid(e.from)} -->${/leaves|wrong/.test(e.when) ? `.-${cell(e.when).slice(0, 24)}.-` : ''} ${mid(e.to)}`);
  o.push('```', '');

  o.push('#### Steps', '', '| # | id | kind | room | lines | chars | gives |', '|---|---|---|---|---|---|---|');
  steps.forEach((s, i) => {
    const ls = stepLines(s);
    o.push(`| ${i + 1} | ${s.id} | ${s.kind} | ${s.room ?? '—'} | ${ls.length} | ${ls.reduce((a, l) => a + (l.text?.th?.length ?? 0), 0)} | ${(s.gives ?? []).join(', ')} |`);
  });
  o.push('');

  o.push('#### Rooms and scenes', '', '| room | floor | scene | image | hotspots |', '|---|---|---|---|---|');
  for (const r of doc.rooms ?? []) {
    const w = r.place ? world?.entries.get(r.place)?.node : undefined;
    const title = r.title ?? (w?.name as Text | undefined);
    const floor = r.floor ?? (w?.floor as number | undefined);
    const sc = (doc.scenes ?? []).find((x) => x.room === r.id);
    const image = sc && world ? (viewFile(world, sc.view) ?? '—').replace(/^public\/img\/(case02\/)?/, '') : null;
    o.push('| ' + t(title) + ' (' + r.id + ') | ' + (floor ?? '—') + ' | ' + (sc?.id ?? (r.locked ? 'locked' : '—')) + ' | ' + (image ?? '—') + ' | ' + ((sc?.hotspots ?? []).map((h) => h.id + (h.to ? '→' + h.to : '') + ' (' + h.x + ', ' + h.y + ')').join('; ') || '—') + ' |');
  }
  o.push('');
  if (doc.chapters?.length) {
    o.push('#### Chapters', '', '| chapter | steps |', '|---|---|');
    for (const c of doc.chapters) o.push('| ' + t(c.title) + ' (' + c.id + ') | ' + c.steps.join(', ') + ' |');
    o.push('');
  }

  if (doc.minigames?.length) {
    o.push('#### Minigames', '', '| id | module | played at | produces |', '|---|---|---|---|');
    for (const m of doc.minigames) o.push(`| ${m.id} | ${m.module} | ${m.playedAtStep ?? ''} | ${cell((m.produces ?? []).join('; '))} |`);
    o.push('');
  }

  if (doc.clues?.length) {
    o.push('#### Clues', '', '| id | clue | found at |', '|---|---|---|');
    for (const c of doc.clues) o.push(`| ${c.id} | ${cell(t(c.title))} | ${c.foundAt ?? ''} |`);
    o.push('');
  }

  const long: string[] = [];
  for (const s of steps) for (const l of stepLines(s)) if ((l.text?.th?.length ?? 0) > LONG_LINE_CHARS) long.push(`- ${s.id}: ${l.text.th.length} chars — ${cell(l.text.th)}`);
  o.push(`#### Long dialogue lines (> ${LONG_LINE_CHARS} chars)`, '', ...(long.length ? long : ['- none']), '');
  return o.join('\n');
}

/**
 * Replace the block between the generated markers in a markdown document. Text outside the markers is kept as is.
 * Throws when the markers are missing or out of order, so a doc is never silently rewritten.
 */
export function spliceGenerated(markdown: string, generated: string): string {
  const a = markdown.indexOf(GEN_START);
  const b = markdown.indexOf(GEN_END);
  if (a < 0 || b < 0) throw new Error(`markers ${GEN_START} … ${GEN_END} not found`);
  if (b < a) throw new Error('generated markers are out of order');
  if (markdown.indexOf(GEN_START, a + 1) >= 0 || markdown.indexOf(GEN_END, b + 1) >= 0) throw new Error('generated markers appear more than once');
  return markdown.slice(0, a + GEN_START.length) + '\n' + generated.trimEnd() + '\n' + markdown.slice(b);
}
