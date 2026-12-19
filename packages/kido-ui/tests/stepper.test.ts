import { describe, expect, it } from "vitest";
import {
  canAdvanceStep,
  canJumpToStep,
  createStepperState,
  getStepStatus,
  isStepperComplete,
  markStepCompleted,
  setStepErrors,
  stepperJump,
  stepperNext,
  stepperPrev,
  type KidoStepperStep,
} from "../src/core/index.js";

const STEPS: KidoStepperStep[] = [
  { id: "details", label: "Details" },
  { id: "receipts", label: "Receipts" },
  { id: "review", label: "Review" },
];

describe("stepper pure-TS state machine", () => {
  it("enforces linear progression and tracks completed steps", () => {
    let state = createStepperState(STEPS, { mode: "linear" });
    expect(state.currentIndex).toBe(0);
    expect(canJumpToStep(STEPS, state, 2)).toBe(false);
    expect(getStepStatus(STEPS, state, 0)).toBe("active");
    expect(getStepStatus(STEPS, state, 1)).toBe("upcoming");

    state = stepperNext(STEPS, state, true);
    expect(state.currentIndex).toBe(1);
    expect(state.completedIds).toEqual(["details"]);
    expect(getStepStatus(STEPS, state, 0)).toBe("completed");

    // Can jump backwards to completed step
    expect(canJumpToStep(STEPS, state, 0)).toBe(true);
    state = stepperPrev(STEPS, state);
    expect(state.currentIndex).toBe(0);
  });

  it("blocks advancing when validation fails or step has errors", () => {
    let state = createStepperState(STEPS, { mode: "linear" });
    expect(canAdvanceStep(STEPS, state, false)).toBe(false);
    expect(stepperNext(STEPS, state, false).currentIndex).toBe(0);

    state = setStepErrors(state, "details", ["Invoice number is required"]);
    expect(getStepStatus(STEPS, state, 0)).toBe("error");
    expect(canAdvanceStep(STEPS, state, true)).toBe(false);

    state = setStepErrors(state, "details", []);
    expect(canAdvanceStep(STEPS, state, true)).toBe(true);
  });

  it("allows jumping to any non-disabled step in non-linear mode", () => {
    let state = createStepperState(STEPS, { mode: "non-linear" });
    expect(canJumpToStep(STEPS, state, 2)).toBe(true);
    state = stepperJump(STEPS, state, 2);
    expect(state.currentIndex).toBe(2);
  });

  it("reports overall completion once all required steps are completed", () => {
    let state = createStepperState(STEPS);
    expect(isStepperComplete(STEPS, state)).toBe(false);
    state = markStepCompleted(state, "details");
    state = markStepCompleted(state, "receipts");
    state = markStepCompleted(state, "review");
    expect(isStepperComplete(STEPS, state)).toBe(true);
  });
});
