<script lang="ts">
  import { t } from '../../lib/i18n';
  import { LabHeader } from '../settings';
  import QuizDashStage from './QuizDashStage.svelte';

  let { onClose }: { onClose: () => void } = $props();
</script>

<section class="qd-lab" data-testid="lab-quiz-dash" aria-label={t('quizDash.title')}>
  <LabHeader title={t('quizDash.title')} moduleId="quiz-dash" {onClose} closeLabel={t('quizDash.close')} />
  <div class="qd-lab-body">
    <QuizDashStage onExit={onClose} />
  </div>
</section>

<style>
  .qd-lab {
    position: absolute;
    inset: 0;
    z-index: 1;
    display: flex;
    flex-direction: column;
    background: var(--surface);
    color: var(--text);
    overflow: hidden;
  }
  .qd-lab-body {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
  }
</style>
