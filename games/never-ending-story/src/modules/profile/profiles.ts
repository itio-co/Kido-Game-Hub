/**
 * Example profile schema (module `profile`), so the God page and the tests have something to show before the first game
 * (Sudoku) registers its own. Not wired into any game: nothing reads it during play.
 */
import { registerProfiles } from './registry.ts';

export const exampleProfiles = registerProfiles({
  ns: 'profile',
  id: 'example',
  owner: 'profile',
  label: { th: 'ตัวอย่างโปรไฟล์ (ยังไม่ต่อกับเกม)', en: 'Example profiles (not wired to a game)' },
  fields: [
    { id: 'mistakesAllowed', type: 'enum', label: { th: 'ผิดได้กี่ครั้งก่อนแพ้', en: 'Mistakes allowed before losing' }, options: [{ value: 'off', label: { th: 'ไม่แพ้', en: 'Off' } }, { value: '3' }, { value: '5' }, { value: '10' }] },
    { id: 'maxHints', type: 'number', label: { th: 'คำใบ้สูงสุด', en: 'Max hints' }, min: 0, max: 9, integer: true },
    { id: 'highlight', type: 'boolean', label: { th: 'ไฮไลต์', en: 'Highlight' } },
  ],
  profiles: [
    { id: 'example-easy', label: { th: 'ง่าย', en: 'Easy' }, when: ['easy'], values: { mistakesAllowed: 'off', maxHints: 3, highlight: true } },
    { id: 'example-normal', label: { th: 'กลาง', en: 'Normal' }, when: ['normal'], values: { mistakesAllowed: '5', maxHints: 3, highlight: true } },
    { id: 'example-hard', label: { th: 'ยาก', en: 'Hard' }, when: ['hard'], values: { mistakesAllowed: '3', maxHints: 1, highlight: false } },
  ],
  fallback: 'example-normal',
});
