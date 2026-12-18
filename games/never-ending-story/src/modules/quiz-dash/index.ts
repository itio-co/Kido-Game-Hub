/** Public entry of the `quiz-dash` lab module (0.1.0, tags.isLab). */
export {
  DECK_ID_RE,
  STARTER_DECKS,
  exportDeckJson,
  importDeckJson,
  pickText,
  starterDeckById,
  validateDeck,
  validateQuestion,
  type LocalizedText,
  type QuizAnswer,
  type QuizDeck,
  type QuizDifficulty,
  type QuizQuestion,
  type QuizQuestionType,
} from './decks.ts';
export {
  ANSWER_BADGES,
  createPassPlayRun,
  createSoloRun,
  maxPossibleScore,
  mulberry32,
  nextPassTurn,
  nextSoloQuestion,
  passPlayStandings,
  prepareQuestions,
  scoreAnswer,
  seededShuffle,
  soloRunFacts,
  startPassTurn,
  submitPassAnswer,
  submitSoloAnswer,
  toRoomQuestions,
  type AnswerBadge,
  type PassPlayRun,
  type PassPlayer,
  type PreparedQuestion,
  type QuizRunFacts,
  type SoloAnswerRecord,
  type SoloRun,
} from './engine.ts';
export { DEFAULT_QUIZ_DASH_SETTINGS, QUIZ_DASH_PROFILE_FIELDS, quizDashProfiles, settingsFor, type PointsMode, type QuizDashSettings } from './profiles.ts';
export { QUIZ_DASH_METRICS, quizDashStars, quizDashTier, starsFor, tierFor, type QuizDashTier } from './ruleSets.ts';
export { GAME_ID, finishRun, onQuizDashEvent, type QuizDashEvent } from './events.ts';
export { clearQuizDashShare, quizDashShareSetting, rememberQuizDashShare } from './share.ts';
export { default as QuizDashStage } from './QuizDashStage.svelte';
export { default as QuizDecksAdmin } from './QuizDecksAdmin.svelte';
