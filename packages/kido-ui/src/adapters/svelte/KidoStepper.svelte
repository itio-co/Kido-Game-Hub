<script lang="ts">
  import {
    canJumpToStep,
    createStepperState,
    getStepStatus,
    stepperJump,
    stepperNext,
    stepperPrev,
    type KidoAdapterRenderContext,
    type KidoResolvedNode,
    type KidoStepperMode,
    type KidoStepperState,
    type KidoStepperStep,
  } from "../../core/index.js";
  import KidoNode from "./KidoNode.svelte";

  interface Props {
    node: KidoResolvedNode;
    context: KidoAdapterRenderContext;
  }

  let { node, context }: Props = $props();

  const steps = $derived<KidoStepperStep[]>(
    Array.isArray(node.props.steps) ? (node.props.steps as KidoStepperStep[]) : []
  );
  const mode = $derived<KidoStepperMode>(
    node.props.mode === "non-linear" ? "non-linear" : "linear"
  );
  const finishLabel = $derived(
    typeof node.props.finishLabel === "string" ? node.props.finishLabel : "Finish"
  );

  let state = $state<KidoStepperState>(createStepperState([]));

  $effect(() => {
    if (state.mode !== mode) {
      state = { ...state, mode };
    }
  });

  $effect(() => {
    if (typeof node.value === "string") {
      const idx = steps.findIndex((s) => s.id === node.value);
      if (idx >= 0 && idx !== state.currentIndex) {
        state = { ...state, currentIndex: idx };
      }
    }
  });

  const activeStep = $derived(steps[state.currentIndex]);
  const isFirst = $derived(state.currentIndex <= 0);
  const isLast = $derived(steps.length === 0 || state.currentIndex >= steps.length - 1);

  function slotClass(name: string): string {
    return node.slots[name]?.className ?? "";
  }

  function syncStep(nextState: KidoStepperState, actionType = "stepChange") {
    state = nextState;
    const step = steps[nextState.currentIndex];
    if (node.bindPath && step) {
      context.setValue(node.bindPath, step.id);
    }
    context.dispatch({
      type: actionType,
      nodeId: node.id,
      component: node.component,
      payload: {
        stepId: step?.id,
        stepIndex: nextState.currentIndex,
        completedIds: nextState.completedIds,
      },
    });
  }

  function handlePrev() {
    syncStep(stepperPrev(steps, state));
  }

  function handleNext() {
    const next = stepperNext(steps, state, true);
    if (isLast) {
      const finishAction =
        typeof node.props.finishAction === "string" ? node.props.finishAction : "stepperFinish";
      syncStep(next, finishAction);
    } else {
      syncStep(next, "stepChange");
    }
  }

  function handleJump(index: number) {
    if (!canJumpToStep(steps, state, index)) return;
    syncStep(stepperJump(steps, state, index));
  }
</script>

<div class={slotClass("root")} data-kido-id={node.id} data-kido-component="stepper">
  <nav class={slotClass("header")} aria-label="Progress steps">
    {#each steps as step, idx (step.id)}
      {@const status = getStepStatus(steps, state, idx)}
      {@const clickable = canJumpToStep(steps, state, idx)}
      <button
        type="button"
        class={status === "active"
          ? slotClass("stepActive")
          : status === "completed"
            ? slotClass("stepCompleted")
            : slotClass("step")}
        aria-current={status === "active" ? "step" : undefined}
        disabled={!clickable}
        onclick={() => handleJump(idx)}
      >
        <span style="display: inline-flex; align-items: center; justify-content: center; width: 1.25rem; height: 1.25rem; border-radius: 999px; background: rgba(255,255,255,0.2); font-size: 0.72rem; font-weight: 700;">
          {status === "completed" ? "✓" : idx + 1}
        </span>
        <span>{step.label}</span>
      </button>
    {/each}
  </nav>

  <div class={slotClass("content")}>
    {#each node.children as child (child.id)}
      {#if !child.props.stepId || child.props.stepId === activeStep?.id}
        <KidoNode node={child} {context} />
      {/if}
    {/each}
  </div>

  <div class={slotClass("footer")}>
    <button
      type="button"
      disabled={isFirst}
      onclick={handlePrev}
      style="padding: 0.45rem 0.9rem; border-radius: var(--kido-radius-md); border: 1px solid var(--kido-border-strong); background: var(--kido-bg-surface-subtle); color: var(--kido-text-primary); font-size: 0.85rem; font-weight: 500; cursor: pointer; opacity: {isFirst ? 0.45 : 1};"
    >
      Previous
    </button>
    <span style="font-size: 0.75rem; color: var(--kido-text-muted);">
      Step {Math.min(state.currentIndex + 1, Math.max(steps.length, 1))} of {steps.length}
    </span>
    <button
      type="button"
      onclick={handleNext}
      style="padding: 0.45rem 1rem; border-radius: var(--kido-radius-md); border: none; background: var(--kido-bg-accent); color: var(--kido-text-on-accent); font-size: 0.85rem; font-weight: 600; cursor: pointer;"
    >
      {isLast ? finishLabel : "Next"}
    </button>
  </div>
</div>
