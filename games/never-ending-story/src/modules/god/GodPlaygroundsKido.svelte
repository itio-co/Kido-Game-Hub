<script lang="ts">
  import type { KidoActionEvent } from '@itio/kido-ui';
  import { t } from '../../lib/i18n';
  import { createNesKidoEngine, NesKidoRenderer } from '../kido-ui-bridge';
  import { playgroundHref, playgroundTarget, type PlaygroundEntry } from './playgroundsRegistry';
  import playgroundsUiYaml from './screens/playgrounds.ui.yaml?raw';
  import playgroundsSchemaYaml from './screens/playgrounds.schema.yaml?raw';

  interface Props {
    entries: readonly PlaygroundEntry[];
    appBaseUrl: string;
    canFlowEditor: boolean;
    canModules: boolean;
    onNavigateSection: (section: string) => void;
    onOpenUrl: (url: string, newTab: boolean) => void;
  }

  let {
    entries,
    appBaseUrl,
    canFlowEditor,
    canModules,
    onNavigateSection,
    onOpenUrl,
  }: Props = $props();

  const liveData = $derived.by(() => {
    const playgroundCards = entries.map((pg) => {
      const href = playgroundHref(pg, appBaseUrl);
      const external = playgroundTarget(pg) === '_blank';
      return {
        id: pg.id,
        title: pg.name,
        description: t(pg.descriptionKey),
        badge: pg.badge ?? 'Demo',
        meta: href,
        actionLabel: t('god.playgrounds.open'),
        href,
        external,
        testid: `god-playground-${pg.id}`,
      };
    });

    const playgroundRows = entries.map((pg) => ({
      id: pg.id,
      name: pg.name,
      badge: pg.badge ?? '—',
      href: playgroundHref(pg, appBaseUrl),
      target: playgroundTarget(pg) === '_blank' ? t('god.playgrounds.targetNewTab') : t('god.playgrounds.targetSameTab'),
    }));

    const editorHref = `${appBaseUrl.replace(/\/+$/, '')}/playgrounds/kido-ui/?mode=editor`;
    const flowHref = `${appBaseUrl.replace(/\/+$/, '')}/editor`;

    const quickActions = [
      {
        id: 'open-kido-editor',
        label: t('god.playgrounds.openEditor'),
        variant: 'primary',
        action: 'openUrl',
        payload: { url: editorHref, newTab: true },
        testid: 'god-pg-open-editor',
      },
      ...(canFlowEditor
        ? [
            {
              id: 'open-flow-editor',
              label: t('god.playgrounds.openFlowEditor'),
              variant: 'secondary',
              action: 'openUrl',
              payload: { url: flowHref, newTab: true },
              testid: 'god-pg-open-flow',
            },
          ]
        : []),
      ...(canModules
        ? [
            {
              id: 'open-modules',
              label: t('god.nav.modules'),
              variant: 'ghost',
              action: 'navigateSection',
              payload: 'modules',
              testid: 'god-pg-open-modules',
            },
          ]
        : []),
    ];

    return {
      header: {
        title: t('god.playgrounds.title'),
        subtitle: t('god.playgrounds.intro'),
        badge: 'Kido UI YAML',
        progressText: t('god.playgrounds.kidoRuntimeNote'),
        status: 'active',
      },
      stats: [
        { id: 'count', label: t('god.playgrounds.statCount'), value: entries.length, tone: 'accent' },
        { id: 'adapter', label: t('god.playgrounds.statAdapter'), value: 'css-vars' },
        { id: 'schema', label: t('god.playgrounds.statSchema'), value: 'kido-ui/0.1', tone: 'success' },
      ],
      quickActions,
      playgroundCards,
      playgroundRows,
    };
  });

  function handleAction(event: KidoActionEvent) {
    if (event.type === 'navigateSection' && typeof event.payload === 'string') {
      onNavigateSection(event.payload);
    } else if (event.type === 'openUrl' && event.payload && typeof event.payload === 'object') {
      const p = event.payload as { url?: unknown; newTab?: unknown };
      if (typeof p.url === 'string') {
        onOpenUrl(p.url, p.newTab !== false);
      }
    }
  }

  const engine = createNesKidoEngine({
    uiSchema: playgroundsUiYaml,
    dataSchema: playgroundsSchemaYaml,
    data: {
      header: { title: '' },
      stats: [],
      quickActions: [],
      playgroundCards: [],
      playgroundRows: [],
    },
    onAction: handleAction,
  });

  $effect(() => {
    engine.setData(liveData);
  });
</script>

<div class="nkb-god-pg" data-testid="god-playgrounds-kido">
  <NesKidoRenderer {engine} testid="god-playgrounds-renderer" />
</div>

<style>
  .nkb-god-pg {
    width: 100%;
    min-width: 0;
  }
</style>
