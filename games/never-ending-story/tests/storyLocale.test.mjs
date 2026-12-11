import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { storyField, storyList } from '../src/modules/event-core/storyText.ts';

const TH = /[\u0E00-\u0E7F]/;
const root = process.cwd();

const grandma = {
  who: 'ย่ามะลิ',
  whoEn: 'Grandma Mali',
  text: 'อัลบั้มหาย',
  textEn: 'The album is missing.',
};
assert.equal(storyField(grandma, 'who', 'en', (key) => key), 'Grandma Mali');
assert.equal(storyField(grandma, 'text', 'en', (key) => key), 'The album is missing.');
assert.equal(storyField({ title: 'ปิด', titleEn: 'Close' }, 'title', 'en', (key) => key), 'Close');
assert.equal(storyField(grandma, 'who', 'th', (key) => key), 'ย่ามะลิ');
assert.equal(
  storyField({ text: 'ending.line.1.child' }, 'text', 'en', (key) => (key === 'ending.line.1.child' ? 'Found it!' : key)),
  'Found it!',
);
assert.deepEqual(storyList({ lines: ['บรรทัดไทย'], linesEn: ['English line'] }, 'lines', 'en', (key) => key), ['English line']);

function isKey(value) {
  return value.includes('.') && !value.includes(' ') && !TH.test(value);
}

function audit(node, path, hits) {
  if (Array.isArray(node)) {
    node.forEach((item, index) => audit(item, `${path}[${index}]`, hits));
    return;
  }
  if (!node || typeof node !== 'object') return;
  for (const key of Object.keys(node)) {
    if (key.endsWith('En')) continue;
    const value = node[key];
    const en = node[`${key}En`];
    if (typeof value === 'string' && TH.test(value) && !isKey(value)) {
      if (typeof en !== 'string' || !en.trim() || TH.test(en)) hits.push(`${path}.${key}`);
    } else if (Array.isArray(value) && value.every((item) => typeof item === 'string') && value.some((item) => TH.test(item))) {
      const okList = Array.isArray(en)
        && en.length === value.length
        && en.every((item) => typeof item === 'string' && item.trim() && !TH.test(item));
      if (!okList) hits.push(`${path}.${key}[]`);
    } else if (value && typeof value === 'object') {
      audit(value, `${path}.${key}`, hits);
    }
  }
}

const hits = [];
for (const file of ['public/data/case-flow.json', 'public/data/screens.json', 'public/data/player-room.json']) {
  audit(JSON.parse(readFileSync(join(root, file), 'utf8')), file, hits);
}
assert.deepEqual(hits, [], hits.slice(0, 12).join('\n'));

const en = JSON.parse(readFileSync(join(root, 'src/modules/challenge/locales/en.json'), 'utf8'));
for (const [key, value] of Object.entries(en)) {
  if (!key.startsWith('challenge.word.') || key === 'challenge.wordN') continue;
  const [answer, clue] = value.split('|');
  assert.ok(answer && TH.test(answer), `${key} answer stays Thai`);
  assert.ok(clue && !TH.test(clue), `${key} clue is English`);
}

console.log('storyLocale: all passed');
