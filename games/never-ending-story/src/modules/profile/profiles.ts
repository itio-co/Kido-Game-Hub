/**
 * Example profile schema (module `profile`), so the God page and the tests have something to show before the first game
 * (Sudoku) registers its own. Not wired into any game: nothing reads it during play.
 */
import { registerProfiles } from './registry.ts';

export const exampleProfiles = registerProfiles({
  ns: 'profile',
  id: 'example',
  owner: 'profile',
  label: 'prf.example.title',
  fields: [
    { id: 'mistakesAllowed', type: 'enum', label: 'prf.example.mistakes', options: [{ value: 'off', label: 'prf.example.mistakes.off' }, { value: '3' }, { value: '5' }, { value: '10' }] },
    { id: 'maxHints', type: 'number', label: 'prf.example.hints', min: 0, max: 9, integer: true },
    { id: 'highlight', type: 'boolean', label: 'prf.example.highlight' },
  ],
  profiles: [
    { id: 'example-easy', label: 'prf.example.easy', when: ['easy'], values: { mistakesAllowed: 'off', maxHints: 3, highlight: true } },
    { id: 'example-normal', label: 'prf.example.normal', when: ['normal'], values: { mistakesAllowed: '5', maxHints: 3, highlight: true } },
    { id: 'example-hard', label: 'prf.example.hard', when: ['hard'], values: { mistakesAllowed: '3', maxHints: 1, highlight: false } },
  ],
  fallback: 'example-normal',
});
