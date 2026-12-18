/**
 * Play profiles of Quiz Dash (GAME-0012 §8) on the common `profile` module (0.1.0).
 * 16 fields and 4 default profiles (quiz-dash-solo, quiz-dash-live, quiz-dash-family, quiz-dash-kids).
 * Code defaults work even before D1 migration 029 is applied.
 */
import { registerProfiles } from '../profile/registry.ts';
import type { ProfileField } from '../profile/schema.ts';

export type PointsMode = 'speed' | 'fixed' | 'accuracy';

export type QuizDashSettings = {
  questionTimeSec: number;
  questionCount: number;
  pointsMode: PointsMode;
  maxPoints: number;
  streakBonus: boolean;
  streakBonusPoints: number;
  streakBonusCap: number;
  showLeaderboard: boolean;
  showAnswersOnPlayer: boolean;
  shuffleQuestions: boolean;
  shuffleAnswers: boolean;
  allowLateJoin: boolean;
  revealSec: number;
  autoAdvance: boolean;
  hostPlays: boolean;
  showExplain: boolean;
};

const on = (th: string, en: string) => ({ th, en });

export const QUIZ_DASH_PROFILE_FIELDS: readonly ProfileField[] = [
  { id: 'questionTimeSec', type: 'number', label: on('เวลาต่อข้อ (วินาที)', 'Time per question (sec)'), min: 5, max: 120, integer: true, unit: on('วินาที', 's') },
  { id: 'questionCount', type: 'number', label: on('จำนวนข้อต่อชุด', 'Questions per round'), min: 1, max: 50, integer: true },
  {
    id: 'pointsMode',
    type: 'enum',
    label: on('วิธีคิดคะแนน', 'Scoring mode'),
    options: [
      { value: 'speed', label: on('ตามความเร็ว', 'Speed bonus') },
      { value: 'fixed', label: on('คะแนนคงที่', 'Fixed points') },
      { value: 'accuracy', label: on('นับเฉพาะความถูก', 'Accuracy only') },
    ],
  },
  { id: 'maxPoints', type: 'number', label: on('คะแนนเต็มต่อข้อ', 'Max points per question'), min: 100, max: 2000, integer: true },
  { id: 'streakBonus', type: 'boolean', label: on('โบนัสตอบถูกติดกัน', 'Streak bonus') },
  { id: 'streakBonusPoints', type: 'number', label: on('โบนัสต่อข้อที่ติดกัน', 'Streak bonus per step'), min: 0, max: 500, integer: true },
  { id: 'streakBonusCap', type: 'number', label: on('เพดานโบนัสต่อข้อ', 'Max streak bonus'), min: 0, max: 2000, integer: true },
  { id: 'showLeaderboard', type: 'boolean', label: on('แสดงกระดานคะแนนระหว่างข้อ', 'Show leaderboard between questions') },
  { id: 'showAnswersOnPlayer', type: 'boolean', label: on('แสดงคำถามบนเครื่องผู้เล่น', 'Show question text on player device') },
  { id: 'shuffleQuestions', type: 'boolean', label: on('สลับลำดับข้อ', 'Shuffle questions') },
  { id: 'shuffleAnswers', type: 'boolean', label: on('สลับตำแหน่งคำตอบ', 'Shuffle answer choices') },
  { id: 'allowLateJoin', type: 'boolean', label: on('ให้เข้าห้องหลังเริ่มได้', 'Allow late join') },
  { id: 'revealSec', type: 'number', label: on('เวลาแสดงเฉลย (วินาที)', 'Reveal duration (sec)'), min: 2, max: 15, integer: true, unit: on('วินาที', 's') },
  { id: 'autoAdvance', type: 'boolean', label: on('ไปข้อถัดไปอัตโนมัติ', 'Auto-advance after reveal') },
  { id: 'hostPlays', type: 'boolean', label: on('พิธีกรตอบเองด้วย', 'Host also plays') },
  { id: 'showExplain', type: 'boolean', label: on('แสดงคำอธิบายตอนเฉลย', 'Show explanation on reveal') },
];

export const DEFAULT_QUIZ_DASH_SETTINGS: QuizDashSettings = {
  questionTimeSec: 20,
  questionCount: 10,
  pointsMode: 'speed',
  maxPoints: 1000,
  streakBonus: true,
  streakBonusPoints: 100,
  streakBonusCap: 500,
  showLeaderboard: true,
  showAnswersOnPlayer: true,
  shuffleQuestions: true,
  shuffleAnswers: true,
  allowLateJoin: false,
  revealSec: 5,
  autoAdvance: false,
  hostPlays: false,
  showExplain: true,
};

export const quizDashProfiles = registerProfiles<QuizDashSettings>({
  ns: 'lab',
  id: 'quiz-dash',
  owner: 'quiz-dash',
  label: on('ศึกตอบไว', 'Quiz Dash'),
  fields: QUIZ_DASH_PROFILE_FIELDS,
  fallback: 'quiz-dash-solo',
  profiles: [
    {
      id: 'quiz-dash-solo',
      label: on('เล่นคนเดียว', 'Solo'),
      when: [{ mode: 'solo' }],
      values: { ...DEFAULT_QUIZ_DASH_SETTINGS, showLeaderboard: false },
    },
    {
      id: 'quiz-dash-family',
      label: on('ครอบครัวสบายๆ', 'Family Relaxed'),
      when: [{ mode: 'live', pace: 'relaxed' }],
      values: {
        ...DEFAULT_QUIZ_DASH_SETTINGS,
        questionTimeSec: 30,
        pointsMode: 'fixed',
        showAnswersOnPlayer: true,
      },
    },
    {
      id: 'quiz-dash-live',
      label: on('ห้องสด', 'Live Room'),
      when: [{ mode: 'live' }],
      values: { ...DEFAULT_QUIZ_DASH_SETTINGS },
    },
    {
      id: 'quiz-dash-kids',
      label: on('เด็ก / ง่าย', 'Kids / Easy'),
      when: [{ difficulty: 'easy' }],
      values: {
        ...DEFAULT_QUIZ_DASH_SETTINGS,
        questionTimeSec: 30,
        questionCount: 5,
      },
    },
  ],
});

export function settingsFor(
  ctx: { mode?: string; difficulty?: string; pace?: string },
  profileId?: string | null,
): { id: string; values: QuizDashSettings } {
  const picked = profileId ? quizDashProfiles.get(profileId) : undefined;
  const cond: Record<string, string> = {};
  if (ctx.mode) cond.mode = ctx.mode;
  if (ctx.difficulty) cond.difficulty = ctx.difficulty;
  if (ctx.pace) cond.pace = ctx.pace;
  const p = picked && !picked.hidden ? picked : quizDashProfiles.select(cond);
  return { id: p.id, values: p.values as unknown as QuizDashSettings };
}
