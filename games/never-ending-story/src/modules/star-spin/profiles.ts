/**
 * Play profiles of Star Spin (GAME-0013 §8) on the common profile module (0.1.0).
 * 13 fields, 4 default profiles selected by { kind } ('prize' | 'party').
 * Code defaults work without D1 rows; God edits them on #/profiles.
 */
import { registerProfiles } from '../profile/registry.ts';
import type { ProfileField } from '../profile/schema.ts';
import type { AnimationStyle, QuotaMode, SliceSizeMode, WheelKind } from './engine.ts';

export type StarSpinProfileSettings = {
  spinDurationSec: number;
  animationStyle: AnimationStyle;
  nearMiss: boolean;
  sound: boolean;
  haptics: boolean;
  sliceSize: SliceSizeMode;
  showProbabilities: boolean;
  allowCustomEdit: boolean;
  removeOnWin: boolean;
  quotaMode: QuotaMode;
  dailySpinLimit: number;
  cooldownSec: number;
  showHistory: boolean;
};

const on = (th: string, en: string) => ({ th, en });

export const STAR_SPIN_PROFILE_FIELDS: readonly ProfileField[] = [
  { id: 'spinDurationSec', type: 'number', label: on('เวลาหมุน (วินาที)', 'Spin duration (sec)'), min: 2, max: 10, step: 0.5 },
  {
    id: 'animationStyle',
    type: 'enum',
    label: on('ลักษณะการหมุน', 'Animation style'),
    options: [
      { value: 'classic', label: on('คลาสสิก', 'Classic') },
      { value: 'bouncy', label: on('เด้งเบาๆ', 'Bouncy') },
      { value: 'slowReveal', label: on('ค่อยๆ ลุ้น', 'Slow reveal') },
    ],
  },
  { id: 'nearMiss', type: 'boolean', label: on('เฉียดช่องข้างๆ (เฉพาะภาพ)', 'Visual near-miss') },
  { id: 'sound', type: 'boolean', label: on('เสียงติ๊กและเสียงฉลอง', 'Tick & celebration sound') },
  { id: 'haptics', type: 'boolean', label: on('สั่นเมื่อหมุดผ่านเข็ม', 'Haptic ticks') },
  {
    id: 'sliceSize',
    type: 'enum',
    label: on('ขนาดช่อง', 'Slice size'),
    options: [
      { value: 'equal', label: on('เท่ากันทุกช่อง', 'Equal') },
      { value: 'byWeight', label: on('ตามน้ำหนัก', 'By weight') },
    ],
  },
  { id: 'showProbabilities', type: 'boolean', label: on('แสดงโอกาสออก (%)', 'Show probabilities (%)') },
  { id: 'allowCustomEdit', type: 'boolean', label: on('ให้ผู้เล่นแก้ช่องเอง (ปาร์ตี้)', 'Allow custom slice editing') },
  { id: 'removeOnWin', type: 'boolean', label: on('เอาช่องที่ออกแล้วออก (ปาร์ตี้)', 'Remove slice on win') },
  {
    id: 'quotaMode',
    type: 'enum',
    label: on('โควตาการหมุน', 'Spin quota mode'),
    options: [
      { value: 'unlimited', label: on('ไม่จำกัด', 'Unlimited') },
      { value: 'daily', label: on('รายวัน (เวลาไทย)', 'Daily (Bangkok time)') },
      { value: 'perEvent', label: on('ต่ออีเวนต์', 'Per event') },
      { value: 'ticket', label: on('ใช้ตั๋วหมุน', 'Ticket') },
    ],
  },
  { id: 'dailySpinLimit', type: 'number', label: on('จำนวนครั้งต่อวัน', 'Daily spin limit'), min: 0, max: 100, step: 1, integer: true },
  { id: 'cooldownSec', type: 'number', label: on('เวลารอระหว่างหมุน (วินาที)', 'Cooldown (sec)'), min: 0, max: 3600, step: 1, integer: true },
  { id: 'showHistory', type: 'boolean', label: on('แสดงประวัติการหมุน', 'Show spin history') },
];

export const starSpinProfiles = registerProfiles<StarSpinProfileSettings>({
  ns: 'lab',
  id: 'star-spin',
  owner: 'star-spin',
  label: on('วงล้อลุ้นดาว', 'Star Spin'),
  fields: STAR_SPIN_PROFILE_FIELDS,
  profiles: [
    {
      id: 'star-spin-prize-lab',
      label: on('รางวัลในแล็บ', 'Prize (Lab)'),
      when: [{ kind: 'prize' }],
      values: {
        spinDurationSec: 5,
        animationStyle: 'classic',
        nearMiss: true,
        sound: true,
        haptics: true,
        sliceSize: 'byWeight',
        showProbabilities: true,
        allowCustomEdit: false,
        removeOnWin: false,
        quotaMode: 'unlimited',
        dailySpinLimit: 1,
        cooldownSec: 0,
        showHistory: true,
      },
    },
    {
      id: 'star-spin-prize-daily',
      label: on('รางวัลรายวัน', 'Prize (Daily)'),
      when: [{ kind: 'prize', quotaMode: 'daily' }],
      values: {
        spinDurationSec: 5,
        animationStyle: 'slowReveal',
        nearMiss: true,
        sound: true,
        haptics: true,
        sliceSize: 'byWeight',
        showProbabilities: false,
        allowCustomEdit: false,
        removeOnWin: false,
        quotaMode: 'daily',
        dailySpinLimit: 1,
        cooldownSec: 0,
        showHistory: true,
      },
    },
    {
      id: 'star-spin-party',
      label: on('ปาร์ตี้', 'Party'),
      when: [{ kind: 'party' }],
      values: {
        spinDurationSec: 4,
        animationStyle: 'bouncy',
        nearMiss: false,
        sound: true,
        haptics: true,
        sliceSize: 'equal',
        showProbabilities: false,
        allowCustomEdit: true,
        removeOnWin: false,
        quotaMode: 'unlimited',
        dailySpinLimit: 0,
        cooldownSec: 0,
        showHistory: true,
      },
    },
    {
      id: 'star-spin-party-elimination',
      label: on('ปาร์ตี้แบบไม่ซ้ำ', 'Party (Elimination)'),
      when: [{ kind: 'party', elimination: 'true' }],
      values: {
        spinDurationSec: 4,
        animationStyle: 'bouncy',
        nearMiss: false,
        sound: true,
        haptics: true,
        sliceSize: 'equal',
        showProbabilities: false,
        allowCustomEdit: true,
        removeOnWin: true,
        quotaMode: 'unlimited',
        dailySpinLimit: 0,
        cooldownSec: 0,
        showHistory: true,
      },
    },
  ],
  fallback: 'star-spin-prize-lab',
});

/** Resolve profile for a wheel kind (or explicit profile id). Party wheels never show probabilities. */
export function settingsForWheel(kind: WheelKind, explicitProfileId?: string | null): { id: string; settings: StarSpinProfileSettings } {
  const found = explicitProfileId ? starSpinProfiles.get(explicitProfileId) : undefined;
  const picked = found && !found.hidden ? found : starSpinProfiles.select({ kind });
  const values = picked.values as unknown as StarSpinProfileSettings;
  const settings: StarSpinProfileSettings = kind === 'party'
    ? { ...values, showProbabilities: false }
    : { ...values };
  return { id: picked.id, settings };
}
