/**
 * River Crossing how-to tags (GDP-0003 rev 7 boat lab). Declarative: a new game
 * adds its own howto.ts; minigame-core is not edited.
 */
import { registerHowTo, type HowToRule } from '../minigame-core/howto.ts';

const carryAll: HowToRule = {
  id: 'carry-all',
  icon: '🚤',
  text: { th: 'พาของทั้งหมดข้ามแม่น้ำด้วยเรือ', en: 'Get everything across the river in the boat.' },
};
const tapLoad: HowToRule = {
  id: 'tap-load',
  icon: '👆',
  text: { th: 'แตะของเพื่อยกขึ้นหรือลงจากเรือ', en: 'Tap an item to load or unload the boat.' },
};
const overload: HowToRule = {
  id: 'overload-stays',
  icon: '🚫',
  text: { th: 'ใส่เกินได้ แต่เรือจะไม่ไป', en: 'You can overload the boat, but it will not leave.' },
};
const tripCounts: HowToRule = {
  id: 'trip-counts',
  icon: '🔁',
  text: { th: 'ไปหรือกลับ นับเป็น 1 รอบ', en: 'Crossing either way counts as one trip.' },
};
const cap2: HowToRule = {
  id: 'boat-capacity-2',
  icon: '⛵',
  slots: 2,
  text: { th: 'เรือรับได้ 2 ชิ้น', en: 'The boat holds 2 items.' },
};
const cap3: HowToRule = {
  id: 'boat-capacity-3',
  icon: '⛵',
  slots: 3,
  text: { th: 'เรือรับได้ 3 ชิ้น', en: 'The boat holds 3 items.' },
};
const weight4: HowToRule = {
  id: 'weight-cap-4',
  icon: '⚖️',
  text: { th: 'น้ำหนักรวมบนเรือไม่เกิน 4', en: 'The boat\'s total weight can be at most 4.' },
};
const weight3: HowToRule = {
  id: 'weight-cap-3',
  icon: '⚖️',
  text: { th: 'น้ำหนักรวมบนเรือไม่เกิน 3', en: 'The boat\'s total weight can be at most 3.' },
};
const itemWeight: HowToRule = {
  id: 'item-weight',
  icon: '🔢',
  text: { th: 'ตัวเลขบนของคือน้ำหนัก', en: 'The number on an item is its weight.' },
};

const BASE = ['carry-all', 'tap-load', 'overload-stays', 'trip-counts'] as const;

export const RIVER_HOWTO = registerHowTo('river-crossing', {
  catalog: {
    [carryAll.id]: carryAll,
    [tapLoad.id]: tapLoad,
    [overload.id]: overload,
    [tripCounts.id]: tripCounts,
    [cap2.id]: cap2,
    [cap3.id]: cap3,
    [weight4.id]: weight4,
    [weight3.id]: weight3,
    [itemWeight.id]: itemWeight,
  },
  families: ['boat-capacity', 'weight-cap'],
  levels: {
    l1: [...BASE, 'boat-capacity-2'],
    l2: [...BASE, 'boat-capacity-2'],
    l3: [...BASE, 'boat-capacity-3', 'weight-cap-4', 'item-weight'],
    l4: [...BASE, 'boat-capacity-3', 'weight-cap-4', 'item-weight'],
    l5: [...BASE, 'boat-capacity-2', 'weight-cap-3', 'item-weight'],
  },
});

export const RIVER_HOWTO_LEVELS = RIVER_HOWTO.levels;
