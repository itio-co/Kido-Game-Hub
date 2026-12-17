/**
 * Play profiles of Sudoku (GDP section 6) on the common profile module. Code defaults work with no D1 rows (migration 029
 * not applied yet); God edits, copies and hides them on #/profiles. The game picks the profile by difficulty unless the lab
 * picked one.
 */
import { registerProfiles } from '../profile/registry.ts';
import type { ProfileField } from '../profile/schema.ts';
import type { Difficulty } from './generator.ts';

export type SudokuSettings = {
  mistakesAllowed: 'off' | '3' | '5' | '10';
  countMistake: 'wrongNumber' | 'conflict';
  timer: 'countUp' | 'countDown' | 'hidden';
  timeLimitSec: number;
  conflictHighlight: boolean;
  sameNumberHighlight: boolean;
  unitHighlight: boolean;
  pencil: boolean;
  autoEraseNotes: boolean;
  undo: boolean;
  /** null = no limit. */
  maxHints: number | null;
};

const on = (th: string, en: string) => ({ th, en });
export const SUDOKU_PROFILE_FIELDS: readonly ProfileField[] = [
  { id: 'mistakesAllowed', type: 'enum', label: on('ผิดได้กี่ครั้งก่อนแพ้', 'Mistakes before a loss'), options: [
    { value: 'off', label: on('ไม่แพ้', 'Never lose') }, { value: '3', label: on('3 ครั้ง', '3') }, { value: '5', label: on('5 ครั้ง', '5') }, { value: '10', label: on('10 ครั้ง', '10') },
  ] },
  { id: 'countMistake', type: 'enum', label: on('นับว่าผิดเมื่อ', 'A mistake is'), options: [
    { value: 'wrongNumber', label: on('เลขไม่ตรงคำตอบ', 'A number that is not the answer') }, { value: 'conflict', label: on('เลขซ้ำในแถว คอลัมน์ หรือกล่อง', 'A number repeated in a row, column or box') },
  ] },
  { id: 'timer', type: 'enum', label: on('ตัวจับเวลา', 'Timer'), options: [
    { value: 'countUp', label: on('นับขึ้น', 'Count up') }, { value: 'countDown', label: on('นับถอยหลัง (หมดเวลาแพ้)', 'Count down (lose at zero)') }, { value: 'hidden', label: on('จับเวลาแต่ไม่แสดง', 'Timed, not shown') },
  ] },
  { id: 'timeLimitSec', type: 'number', label: on('เวลาจำกัด (วินาที) เมื่อนับถอยหลัง', 'Time limit (seconds) when counting down'), min: 60, max: 7200, integer: true, unit: on('วินาที', 's') },
  { id: 'conflictHighlight', type: 'boolean', label: on('ไฮไลต์เลขที่ซ้ำกัน', 'Highlight repeated numbers') },
  { id: 'sameNumberHighlight', type: 'boolean', label: on('ไฮไลต์เลขเดียวกับช่องที่เลือก', 'Highlight the same number') },
  { id: 'unitHighlight', type: 'boolean', label: on('ไฮไลต์แถว คอลัมน์ กล่องของช่องที่เลือก', 'Highlight the row, column and box') },
  { id: 'pencil', type: 'boolean', label: on('ดินสอจดตัวเลข', 'Pencil notes') },
  { id: 'autoEraseNotes', type: 'boolean', label: on('ลบตัวเลขจดที่ซ้ำให้อัตโนมัติ', 'Auto-erase notes') },
  { id: 'undo', type: 'boolean', label: on('ปุ่มย้อนกลับ', 'Undo') },
  { id: 'maxHints', type: 'number', label: on('คำใบ้สูงสุดต่อกระดาน (ว่าง = ไม่จำกัด)', 'Hints per board (empty = no limit)'), min: 0, max: 99, integer: true, nullable: true },
];

/** GDP table, with the owner's answers (2026-12-17): the helpers the GDP table does not list (unit highlight, pencil,
 *  auto-erase, undo) are on in every profile, timeLimitSec 1200, and hints are unlimited (null) in every profile. */
const BASE: SudokuSettings = {
  mistakesAllowed: '5', countMistake: 'wrongNumber', timer: 'countUp', timeLimitSec: 1200,
  conflictHighlight: true, sameNumberHighlight: true, unitHighlight: true, pencil: true, autoEraseNotes: true, undo: true, maxHints: null,
};

export const sudokuProfiles = registerProfiles<SudokuSettings>({
  ns: 'lab', id: 'sudoku', owner: 'sudoku', label: on('ซูโดกุ', 'Sudoku'),
  fields: SUDOKU_PROFILE_FIELDS,
  fallback: 'sudoku-normal',
  profiles: [
    { id: 'sudoku-easy', label: on('ง่าย', 'Easy'), when: [{ difficulty: 'easy' }], values: { ...BASE, mistakesAllowed: 'off', maxHints: null } },
    { id: 'sudoku-normal', label: on('ปานกลาง', 'Normal'), when: [{ difficulty: 'normal' }], values: { ...BASE } },
    { id: 'sudoku-hard', label: on('ยาก', 'Hard'), when: [{ difficulty: 'hard' }], values: { ...BASE, mistakesAllowed: '3', conflictHighlight: false, maxHints: null } },
  ],
});

/** The profile in force: the lab's pick when it exists and is not hidden, else the one for the difficulty. Never throws. */
export function settingsFor(difficulty: Difficulty, profileId?: string | null): { id: string; values: SudokuSettings } {
  const picked = profileId ? sudokuProfiles.get(profileId) : undefined;
  const p = picked && !picked.hidden ? picked : sudokuProfiles.select({ difficulty });
  return { id: p.id, values: p.values as unknown as SudokuSettings };
}
