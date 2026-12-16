/** Test fixture only (owner decision Q7: no example profiles in the shipped code). Example schema + profiles used by the profile tests. */
/** Test fixture only (owner decision Q7: no example profiles in the shipped code). Example schema + profiles used by the profile tests. */
/** Test fixture only (owner decision Q7: no example profiles in the shipped code). Example schema + profiles used by the profile tests. */
/** Test fixture only (owner decision Q7: no example profiles in the shipped code). Example schema + profiles used by the profile tests. */
import { registerProfiles } from '../src/modules/profile/registry.ts';

export const exampleProfiles = registerProfiles({
  ns: 'profile',
  id: 'example',
  owner: 'profile',
  label: { th: 'โปรไฟล์ตัวอย่าง (fixture)', en: 'Example profiles (fixture)' },
  fields: [
    { id: 'mistakesAllowed', type: 'enum', label: { th: 'จำนวนที่ผิดได้ก่อนแพ้', en: 'Mistakes allowed before losing' }, options: [{ value: 'off', label: { th: 'ปิด', en: 'Off' } }, { value: '3' }, { value: '5' }, { value: '10' }] },
    { id: 'maxHints', type: 'number', label: { th: 'คำใบ้สูงสุด', en: 'Max hints' }, min: 0, max: 9, integer: true },
    { id: 'highlight', type: 'boolean', label: { th: 'ไฮไลต์', en: 'Highlight' } },
  ],
  profiles: [
    { id: 'example-easy', label: { th: 'ง่าย', en: 'Easy' }, when: [{ difficulty: 'easy' }], values: { mistakesAllowed: 'off', maxHints: 3, highlight: true } },
    { id: 'example-normal', label: { th: 'ปกติ', en: 'Normal' }, when: [{ difficulty: 'normal' }], values: { mistakesAllowed: '5', maxHints: 3, highlight: true } },
    { id: 'example-hard', label: { th: 'ยาก', en: 'Hard' }, when: [{ difficulty: 'hard' }, { difficulty: 'normal', level: 10 }], values: { mistakesAllowed: '3', maxHints: 1, highlight: false } },
  ],
  fallback: 'example-normal',
});
