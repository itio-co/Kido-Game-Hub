/** Canonical difficulty ids stored in the player save. Old Thai labels are mapped on read. */

export const FLOW_DIFFICULTY_IDS = ['easy', 'medium', 'hard'] as const;
export type FlowDifficulty = (typeof FLOW_DIFFICULTY_IDS)[number];

const ALIASES: Record<string, FlowDifficulty> = {
  easy: 'easy',
  medium: 'medium',
  hard: 'hard',
  normal: 'medium',
  'ง่าย': 'easy',
  'ปานกลาง': 'medium',
  'ยาก': 'hard',
};

export function flowDifficulty(raw: unknown): FlowDifficulty {
  if (typeof raw !== 'string') return 'medium';
  const trimmed = raw.trim();
  return ALIASES[trimmed] ?? ALIASES[trimmed.toLowerCase()] ?? 'medium';
}

export function isFlowDifficulty(value: unknown): value is FlowDifficulty {
  return value === 'easy' || value === 'medium' || value === 'hard';
}
