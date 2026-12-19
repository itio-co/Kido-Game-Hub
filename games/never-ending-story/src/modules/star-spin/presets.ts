import { palette } from '../theme/palette.ts';
/**
 * Built-in starter wheel presets for Star Spin (GAME-0013 §10).
 * Used as code defaults when D1 has no rows yet, and seeded into the Lab / God UI.
 */
import type { WheelPreset, WheelSlice } from './engine.ts';

function slice(
  id: string,
  ordinal: number,
  label: string,
  color: string,
  icon: string,
  outcomeType: WheelSlice['outcomeType'],
  outcomeValue: string,
  weight: number,
  stock: number | null = null,
): WheelSlice {
  return { id, ordinal, label, color, icon, outcomeType, outcomeValue, weight, stock, stockRemaining: stock };
}

const PRIZE_SLICES = (prefix: string): WheelSlice[] => [
  slice(`${prefix}-s1`, 0, '+1 ดาว', palette.starSpin.slices[0], '⭐', 'star', '1', 35),
  slice(`${prefix}-s2`, 1, '+3 ดาว', palette.starSpin.slices[5], '🌟', 'star', '3', 24),
  slice(`${prefix}-s3`, 2, '+5 ดาว', palette.starSpin.slices[2], '✨', 'star', '5', 12),
  slice(`${prefix}-s4`, 3, '+10 ดาว', palette.starSpin.slices[4], '💫', 'star', '10', 4),
  slice(`${prefix}-s5`, 4, 'สติกเกอร์', palette.starSpin.slices[3], '🏷️', 'item', 'fan-sticker', 8),
  slice(`${prefix}-s6`, 5, 'หมุนฟรี', palette.starSpin.slices[7], '🔄', 'free_spin', '1', 10),
  slice(`${prefix}-s7`, 6, 'ลองใหม่พรุ่งนี้นะ', palette.starSpin.sand, '🍀', 'nothing', '', 7),
];

const partySlice = (prefix: string, ordinal: number, label: string, color: string, icon: string): WheelSlice =>
  slice(`${prefix}-s${ordinal + 1}`, ordinal, label, color, icon, 'text', label, 1);

export const BUILTIN_PRESETS: readonly WheelPreset[] = [
  {
    id: 'prize-lab',
    ownerPlayerId: null,
    titleTh: 'ลุ้นดาวกับย่า',
    titleEn: "Grandma's Star Spin",
    kind: 'prize',
    theme: 'storybook',
    profileId: 'star-spin-prize-lab',
    eventTag: null,
    active: true,
    startsAt: null,
    endsAt: null,
    quotaMode: 'unlimited',
    quotaLimit: 0,
    cooldownSec: 0,
    slices: PRIZE_SLICES('plab'),
  },
  {
    id: 'prize-daily',
    ownerPlayerId: null,
    titleTh: 'ลุ้นดาวรายวัน',
    titleEn: 'Daily Star Spin',
    kind: 'prize',
    theme: 'storybook',
    profileId: 'star-spin-prize-daily',
    eventTag: null,
    active: true,
    startsAt: null,
    endsAt: null,
    quotaMode: 'daily',
    quotaLimit: 1,
    cooldownSec: 0,
    slices: PRIZE_SLICES('pday'),
  },
  {
    id: 'party-dishes',
    ownerPlayerId: null,
    titleTh: 'ใครล้างจาน',
    titleEn: 'Who Washes the Dishes?',
    kind: 'party',
    theme: 'storybook',
    profileId: 'star-spin-party',
    eventTag: null,
    active: true,
    startsAt: null,
    endsAt: null,
    quotaMode: 'unlimited',
    quotaLimit: 0,
    cooldownSec: 0,
    slices: [
      partySlice('dish', 0, 'ปู่', palette.starSpin.slices[0], '👴'),
      partySlice('dish', 1, 'ย่ามะลิ', palette.starSpin.slices[1], '👵'),
      partySlice('dish', 2, 'ลุงเมฆ', palette.starSpin.slices[2], '🧔'),
      partySlice('dish', 3, 'แม่', palette.starSpin.slices[3], '👩'),
      partySlice('dish', 4, 'น้องหนู', palette.starSpin.slices[4], '👧'),
    ],
  },
  {
    id: 'party-dinner',
    ownerPlayerId: null,
    titleTh: 'เมนูเย็นนี้',
    titleEn: "What's for Dinner?",
    kind: 'party',
    theme: 'storybook',
    profileId: 'star-spin-party',
    eventTag: null,
    active: true,
    startsAt: null,
    endsAt: null,
    quotaMode: 'unlimited',
    quotaLimit: 0,
    cooldownSec: 0,
    slices: [
      partySlice('din', 0, 'ผัดกะเพรา', palette.starSpin.slices[1], '🍳'),
      partySlice('din', 1, 'ต้มยำ', palette.starSpin.slices[8], '🍲'),
      partySlice('din', 2, 'ข้าวผัด', palette.starSpin.slices[0], '🍚'),
      partySlice('din', 3, 'แกงจืด', palette.starSpin.slices[2], '🥣'),
      partySlice('din', 4, 'ส้มตำ', palette.starSpin.slices[7], '🥗'),
    ],
  },
  {
    id: 'party-chores',
    ownerPlayerId: null,
    titleTh: 'งานบ้านวันนี้',
    titleEn: "Today's Chores",
    kind: 'party',
    theme: 'storybook',
    profileId: 'star-spin-party-elimination',
    eventTag: null,
    active: true,
    startsAt: null,
    endsAt: null,
    quotaMode: 'unlimited',
    quotaLimit: 0,
    cooldownSec: 0,
    slices: [
      partySlice('chr', 0, 'กวาดบ้าน', palette.starSpin.slices[0], '🧹'),
      partySlice('chr', 1, 'รดน้ำต้นไม้', palette.starSpin.slices[2], '🪴'),
      partySlice('chr', 2, 'พับผ้า', palette.starSpin.slices[3], '👕'),
      partySlice('chr', 3, 'ล้างจาน', palette.starSpin.slices[6], '🍽️'),
      partySlice('chr', 4, 'เก็บของเล่น', palette.starSpin.slices[4], '🧸'),
    ],
  },
  {
    id: 'party-missions',
    ownerPlayerId: null,
    titleTh: 'ภารกิจสนุก',
    titleEn: 'Fun Missions',
    kind: 'party',
    theme: 'storybook',
    profileId: 'star-spin-party',
    eventTag: null,
    active: true,
    startsAt: null,
    endsAt: null,
    quotaMode: 'unlimited',
    quotaLimit: 0,
    cooldownSec: 0,
    slices: [
      partySlice('msn', 0, 'ร้องเพลง 1 ท่อน', palette.starSpin.slices[0], '🎤'),
      partySlice('msn', 1, 'ทำท่าสัตว์', palette.starSpin.slices[2], '🐾'),
      partySlice('msn', 2, 'เล่าเรื่องตลก', palette.starSpin.slices[1], '😄'),
      partySlice('msn', 3, 'วาดรูปดาว', palette.starSpin.slices[4], '⭐'),
    ],
  },
];

export function clonePreset(p: WheelPreset): WheelPreset {
  return {
    ...p,
    slices: p.slices.map((s) => ({ ...s })),
  };
}

export function builtinPresetById(id: string): WheelPreset | null {
  const found = BUILTIN_PRESETS.find((p) => p.id === id);
  return found ? clonePreset(found) : null;
}
