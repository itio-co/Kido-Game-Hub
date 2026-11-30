import { DEFAULT_BREAKPOINT, type DockConfig, type DockPanelId, type DockSide } from './types.ts';

export function dockConfig() {
  const cfg: DockConfig = {
    screen: 'event',
    breakpoint: { ...DEFAULT_BREAKPOINT },
    panels: [],
  };
  const api = {
    screen(name: string) {
      cfg.screen = name;
      return api;
    },
    breakpoint(minWidth: number, minAspect: number) {
      cfg.breakpoint = { minWidth, minAspect };
      return api;
    },
    panel(id: DockPanelId, opts: { side: DockSide; order?: number; pinned?: boolean }) {
      cfg.panels.push({
        id,
        side: opts.side,
        order: opts.order ?? cfg.panels.length,
        pinned: opts.pinned !== false,
      });
      return api;
    },
    build(): DockConfig {
      return {
        screen: cfg.screen,
        breakpoint: { ...cfg.breakpoint },
        panels: cfg.panels.map((panel) => ({ ...panel })),
      };
    },
  };
  return api;
}

/** Approved variant B, used when the event YAML has not been loaded yet. */
export function defaultEventDock(): DockConfig {
  return dockConfig()
    .screen('event')
    .breakpoint(900, 1.2)
    .panel('map', { side: 'left', order: 0, pinned: true })
    .panel('helper', { side: 'left', order: 1, pinned: true })
    .panel('notebook', { side: 'right', order: 0, pinned: true })
    .panel('bag', { side: 'right', order: 1, pinned: true })
    .build();
}
