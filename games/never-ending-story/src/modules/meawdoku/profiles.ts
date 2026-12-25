/**
 * Play profiles of Meawdoku (GAME-0014 section 7) on the common profile module. Code defaults work with no D1 rows
 * (migration 029 not applied yet); God edits, copies and hides them on #/profiles. The game picks the profile by
 * difficulty unless the lab picked one. Board size stays with the difficulty, not in the profile.
 */
import { registerProfiles, setProfileOverrides } from '../profile/registry.ts';
import { appStorage } from '../../lib/deployment.ts';
import type { ProfileField } from '../profile/schema.ts';
import type { Difficulty } from './generator.ts';

export type MeawdokuSettings = {
  lives: 'off' | '1' | '3' | '5';
  controls: 'hamdoku' | 'modeToggle';
  timer: 'countUp' | 'hidden';
  autoX: boolean;
  regionHighlight: boolean;
  regionPatterns: boolean;
  showRegionBorders: boolean;
  undo: boolean;
  /** null = no limit. */
  maxHints: number | null;
  /** Board policy: fewest cushions a colour region may have (1..board size). Used when a board is built. */
  minRegionSize: number;
  animations: boolean;
  sound: boolean;
  haptics: boolean;
  /**
   * How finish time becomes a bonus. none: time is not scored. speed-tiers: stepped bonus.
   * smooth-decay: bonus falls smoothly with time. Time is never deducted.
   */
  timeBonus: 'none' | 'speed-tiers' | 'smooth-decay';
  comboDecaySec: number;
  comboStepPoints: number;
};

const on = (th: string, en: string) => ({ th, en });
export const MEAWDOKU_PROFILE_FIELDS: readonly ProfileField[] = [
  { id: 'lives', type: 'enum', label: on('ชีวิต (ปลาทู) ก่อนแพ้', 'Lives (mackerel) before a loss'), options: [
    { value: 'off', label: on('ไม่แพ้', 'Never lose') }, { value: '1', label: on('1 ชีวิต', '1') }, { value: '3', label: on('3 ชีวิต', '3') }, { value: '5', label: on('5 ชีวิต', '5') },
  ] },
  { id: 'controls', type: 'enum', label: on('วิธีแตะ', 'Controls'), options: [
    { value: 'hamdoku', label: on('แตะ = X, แตะสองครั้ง = แมว', 'Tap = X, double tap = cat') },
    { value: 'modeToggle', label: on('ปุ่มสลับ X / แมว', 'X / cat mode button') },
  ] },
  { id: 'timer', type: 'enum', label: on('ตัวจับเวลา', 'Timer'), options: [
    { value: 'countUp', label: on('นับขึ้น', 'Count up') }, { value: 'hidden', label: on('จับเวลาแต่ไม่แสดง', 'Timed, not shown') },
  ] },
  { id: 'autoX', type: 'boolean', label: on('ปุ่ม X อัตโนมัติ (กดเอง ไม่เติมให้)', 'Auto-X button (manual, never fills by itself)') },
  { id: 'regionHighlight', type: 'boolean', label: on('ไฮไลต์แถว คอลัมน์ พื้นที่ และช่องรอบแมว', 'Highlight the row, column, region and neighbours') },
  { id: 'regionPatterns', type: 'boolean', label: on('ลายบนเบาะ (ช่วยคนแยกสีลำบาก)', 'Patterns on cushions (colour-blind aid)') },
  { id: 'showRegionBorders', type: 'boolean', label: on('เส้นขอบพื้นที่หนา', 'Thick region borders') },
  { id: 'undo', type: 'boolean', label: on('ปุ่มย้อนกลับ', 'Undo') },
  { id: 'maxHints', type: 'number', label: on('คำใบ้สูงสุดต่อกระดาน (ว่าง = ไม่จำกัด)', 'Hints per board (empty = no limit)'), min: 0, max: 99, integer: true, nullable: true },
  { id: 'minRegionSize', type: 'number', label: on('เบาะขั้นต่ำต่อสี (ใช้ตอนสร้างกระดาน)', 'Minimum cushions per colour (used when a board is built)'), min: 1, max: 10, integer: true },
  { id: 'animations', type: 'boolean', label: on('แอนิเมชันเล็กๆ', 'Small animations') },
  { id: 'sound', type: 'boolean', label: on('เสียงของเกมนี้ (ต้องเปิดเสียงรวมด้วย)', 'Sounds for this game (global sound must be on too)') },
  { id: 'haptics', type: 'boolean', label: on('สั่นสั้นๆ เมื่อวางแมว', 'Short vibration when a cat is placed') },
  { id: 'timeBonus', type: 'enum', label: on('โบนัสเวลา (ได้โบนัสคะแนนเพิ่มเมื่อเล่นจบเร็ว)', 'Time bonus (Award bonus points for finishing faster)'), options: [
    { value: 'none', label: on('ไม่คิดเวลา', 'No time bonus') },
    { value: 'speed-tiers', label: on('ขั้นบันไดความเร็ว', 'Speed tiers') },
    { value: 'smooth-decay', label: on('เส้นโค้งลดหลั่น', 'Smooth decay') },
  ] },
  { id: 'comboDecaySec', type: 'number', label: on('เวลาคอมโบ (วินาที) วางแมวถูกตัวถัดไปภายในเวลานี้เพื่อต่อคอมโบ (0 = ปิดคอมโบ)', 'Combo decay (seconds): place the next right cat within this time to keep the combo (0 = combo off)'), min: 0, max: 60, integer: true, unit: on('วินาที', 's') },
  { id: 'comboStepPoints', type: 'number', label: on('โบนัสคอมโบต่อขั้น (x2 = +ขั้น, x3 = +2 ขั้น, …)', 'Combo bonus per step (x2 = +step, x3 = +2 steps, …)'), min: 0, max: 1000, integer: true },
];

const BASE: Omit<MeawdokuSettings, 'timeBonus' | 'maxHints'> = {
  lives: '3', controls: 'hamdoku', timer: 'countUp', autoX: false,
  regionHighlight: false, regionPatterns: false, showRegionBorders: false, undo: true, minRegionSize: 2,
  animations: true, sound: true, haptics: false,
  comboStepPoints: 50,
  comboDecaySec: 12,
};

/** Default combo decay per difficulty: easy 15 s, normal 12 s, hard 8 s (playtest tuning, was 7 / 5 / 3). */
export const COMBO_DECAY_SEC: Record<Difficulty, number> = { easy: 15, normal: 12, hard: 8 };

export const meawdokuProfiles = registerProfiles<MeawdokuSettings>({
  ns: 'lab', id: 'meawdoku', owner: 'meawdoku', label: on('เหมียวดูกุ', 'Meawdoku'),
  fields: MEAWDOKU_PROFILE_FIELDS,
  fallback: 'meawdoku-normal',
  profiles: [
    { id: 'meawdoku-easy', label: on('ง่าย', 'Easy'), when: [{ difficulty: 'easy' }], values: { ...BASE, minRegionSize: 1, maxHints: 5, timeBonus: 'none', comboDecaySec: COMBO_DECAY_SEC.easy } },
    { id: 'meawdoku-normal', label: on('ปานกลาง', 'Normal'), when: [{ difficulty: 'normal' }], values: { ...BASE, minRegionSize: 2, maxHints: 3, timeBonus: 'speed-tiers', comboDecaySec: COMBO_DECAY_SEC.normal } },
    { id: 'meawdoku-hard', label: on('ยาก', 'Hard'), when: [{ difficulty: 'hard' }], values: { ...BASE, minRegionSize: 3, maxHints: 2, timeBonus: 'smooth-decay', comboDecaySec: COMBO_DECAY_SEC.hard } },
  ],
});

/** The profile in force: the lab's pick when it exists and is not hidden, else the one for the difficulty. Never throws. */
/**
 * The lab runs as a standalone module with its own copy of the profile registry, which never receives the
 * overrides the host loaded from GET /api/profiles. Read the device copy God saved (nesg.profiles.v1) so a
 * #/profiles edit, such as switching regionHighlight back on, reaches the board. Never throws.
 */
function loadCachedProfileOverrides(): void {
  try {
    const raw = typeof localStorage === 'undefined' ? null : appStorage.getItem('nesg.profiles.v1');
    if (raw) setProfileOverrides(JSON.parse(raw));
  } catch { /* keep the code defaults */ }
}

export function settingsFor(difficulty: Difficulty, profileId?: string | null): { id: string; values: MeawdokuSettings } {
  loadCachedProfileOverrides();
  const picked = profileId ? meawdokuProfiles.get(profileId) : undefined;
  const p = picked && !picked.hidden ? picked : meawdokuProfiles.select({ difficulty });
  return { id: p.id, values: p.values as unknown as MeawdokuSettings };
}
