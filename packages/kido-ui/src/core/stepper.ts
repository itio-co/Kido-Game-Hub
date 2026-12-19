/**
 * Kido UI Pure-TS Stepper / Wizard State Machine — ZERO framework or DOM imports.
 * Supports linear and non-linear modes, step completion tracking, and validation gating.
 */

export interface KidoStepperStep {
  id: string;
  label: string;
  description?: string;
  optional?: boolean;
  disabled?: boolean;
}

export type KidoStepperMode = "linear" | "non-linear";

export type KidoStepStatus = "completed" | "active" | "upcoming" | "error" | "disabled";

export interface KidoStepperState {
  currentIndex: number;
  completedIds: string[];
  mode: KidoStepperMode;
  errorsByStep: Record<string, string[]>;
}

function clampStepIndex(steps: readonly KidoStepperStep[], index: number): number {
  if (steps.length === 0) return 0;
  return Math.min(Math.max(0, Math.floor(index)), steps.length - 1);
}

export function createStepperState(
  steps: readonly KidoStepperStep[],
  init?: {
    currentStepId?: string;
    currentIndex?: number;
    completedIds?: readonly string[];
    mode?: KidoStepperMode;
  }
): KidoStepperState {
  let idx = 0;
  if (init?.currentStepId) {
    const found = steps.findIndex((s) => s.id === init.currentStepId);
    if (found >= 0) idx = found;
  } else if (typeof init?.currentIndex === "number") {
    idx = clampStepIndex(steps, init.currentIndex);
  }
  return {
    currentIndex: idx,
    completedIds: init?.completedIds ? Array.from(new Set(init.completedIds)) : [],
    mode: init?.mode ?? "linear",
    errorsByStep: {},
  };
}

export function getStepStatus(
  steps: readonly KidoStepperStep[],
  state: KidoStepperState,
  index: number
): KidoStepStatus {
  const step = steps[index];
  if (!step) return "upcoming";
  if (step.disabled) return "disabled";
  const errs = state.errorsByStep[step.id];
  if (errs && errs.length > 0) return "error";
  if (index === state.currentIndex) return "active";
  if (state.completedIds.includes(step.id)) return "completed";
  return "upcoming";
}

export function canJumpToStep(
  steps: readonly KidoStepperStep[],
  state: KidoStepperState,
  targetIndex: number
): boolean {
  if (targetIndex < 0 || targetIndex >= steps.length) return false;
  const target = steps[targetIndex];
  if (!target || target.disabled) return false;
  if (targetIndex === state.currentIndex) return true;
  if (state.mode === "non-linear") return true;
  if (targetIndex < state.currentIndex) return true;

  // In linear mode, all preceding non-optional, non-disabled steps must be completed.
  for (let i = 0; i < targetIndex; i++) {
    const step = steps[i]!;
    if (step.disabled || step.optional) continue;
    const errs = state.errorsByStep[step.id];
    if (errs && errs.length > 0) return false;
    if (!state.completedIds.includes(step.id)) return false;
  }
  return true;
}

export function canAdvanceStep(
  steps: readonly KidoStepperStep[],
  state: KidoStepperState,
  isCurrentValid = true
): boolean {
  if (steps.length === 0) return false;
  const current = steps[state.currentIndex];
  if (!current) return false;
  if (!isCurrentValid) return false;
  const errs = state.errorsByStep[current.id];
  if (errs && errs.length > 0) return false;
  return true;
}

export function stepperNext(
  steps: readonly KidoStepperStep[],
  state: KidoStepperState,
  isCurrentValid = true
): KidoStepperState {
  if (!canAdvanceStep(steps, state, isCurrentValid)) {
    return state;
  }
  const current = steps[state.currentIndex]!;
  const completedIds = state.completedIds.includes(current.id)
    ? state.completedIds
    : [...state.completedIds, current.id];

  let nextIndex = state.currentIndex;
  for (let i = state.currentIndex + 1; i < steps.length; i++) {
    if (!steps[i]?.disabled) {
      nextIndex = i;
      break;
    }
  }

  return {
    ...state,
    currentIndex: nextIndex,
    completedIds,
  };
}

export function stepperPrev(
  steps: readonly KidoStepperStep[],
  state: KidoStepperState
): KidoStepperState {
  for (let i = state.currentIndex - 1; i >= 0; i--) {
    if (!steps[i]?.disabled) {
      return { ...state, currentIndex: i };
    }
  }
  return state;
}

export function stepperJump(
  steps: readonly KidoStepperStep[],
  state: KidoStepperState,
  targetIndex: number
): KidoStepperState {
  if (!canJumpToStep(steps, state, targetIndex)) {
    return state;
  }
  return {
    ...state,
    currentIndex: targetIndex,
  };
}

export function markStepCompleted(
  state: KidoStepperState,
  stepId: string,
  completed = true
): KidoStepperState {
  const has = state.completedIds.includes(stepId);
  if (completed && has) return state;
  if (!completed && !has) return state;
  return {
    ...state,
    completedIds: completed
      ? [...state.completedIds, stepId]
      : state.completedIds.filter((id) => id !== stepId),
  };
}

export function setStepErrors(
  state: KidoStepperState,
  stepId: string,
  errors: readonly string[]
): KidoStepperState {
  const nextErrors = { ...state.errorsByStep };
  if (errors.length === 0) {
    delete nextErrors[stepId];
  } else {
    nextErrors[stepId] = [...errors];
  }
  return {
    ...state,
    errorsByStep: nextErrors,
  };
}

export function isStepperComplete(
  steps: readonly KidoStepperStep[],
  state: KidoStepperState
): boolean {
  return steps.every((step) => {
    if (step.disabled || step.optional) return true;
    const errs = state.errorsByStep[step.id];
    if (errs && errs.length > 0) return false;
    return state.completedIds.includes(step.id);
  });
}
