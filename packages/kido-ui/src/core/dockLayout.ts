/**
 * Kido UI Declarative Dock Layout — 4-Zone VS Code Workbench Shell (100% Pure TypeScript).
 *
 * Zones: "left" | "main" | "right" | "bottom"
 * Supports moving panels across zones, toggling zone collapse, resizing splitters,
 * and safe JSON + localStorage persistence.
 */

export type KidoDockZone = "left" | "main" | "right" | "bottom";
export type KidoResizableDockZone = "left" | "right" | "bottom";

export interface KidoDockPanel {
  id: string;
  title: string;
  icon?: string;
  zone: KidoDockZone;
  order: number;
  closable?: boolean;
}

export interface KidoDockZoneSizes {
  leftPx: number;
  rightPx: number;
  bottomPx: number;
}

export interface KidoDockZoneCollapsed {
  left: boolean;
  right: boolean;
  bottom: boolean;
}

export interface KidoDockLayoutState {
  version: 1;
  panels: KidoDockPanel[];
  sizes: KidoDockZoneSizes;
  collapsed: KidoDockZoneCollapsed;
  activePanelByZone: Record<KidoDockZone, string | null>;
}

export const KIDO_DOCK_ZONES: readonly KidoDockZone[] = ["left", "main", "right", "bottom"];

export const DEFAULT_DOCK_ZONE_SIZES: KidoDockZoneSizes = {
  leftPx: 260,
  rightPx: 330,
  bottomPx: 245,
};

export const DOCK_ZONE_BOUNDS: Record<KidoResizableDockZone, { min: number; max: number }> = {
  left: { min: 180, max: 540 },
  right: { min: 220, max: 560 },
  bottom: { min: 140, max: 520 },
};

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function isValidZone(value: unknown): value is KidoDockZone {
  return value === "left" || value === "main" || value === "right" || value === "bottom";
}

export function getZonePanels(layout: KidoDockLayoutState, zone: KidoDockZone): KidoDockPanel[] {
  return layout.panels
    .filter((p) => p.zone === zone)
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}

function normalizeActivePanels(
  panels: KidoDockPanel[],
  preferred: Partial<Record<KidoDockZone, string | null>>
): Record<KidoDockZone, string | null> {
  const result: Record<KidoDockZone, string | null> = {
    left: null,
    main: null,
    right: null,
    bottom: null,
  };
  for (const zone of KIDO_DOCK_ZONES) {
    const inZone = panels
      .filter((p) => p.zone === zone)
      .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
    if (inZone.length === 0) {
      result[zone] = null;
      continue;
    }
    const pref = preferred[zone];
    result[zone] = pref && inZone.some((p) => p.id === pref) ? pref : inZone[0].id;
  }
  return result;
}

export function createDockLayout(
  panels: readonly KidoDockPanel[],
  overrides?: {
    sizes?: Partial<KidoDockZoneSizes>;
    collapsed?: Partial<KidoDockZoneCollapsed>;
    activePanelByZone?: Partial<Record<KidoDockZone, string | null>>;
  }
): KidoDockLayoutState {
  const clonedPanels = panels.map((p) => ({ ...p }));
  const sizes: KidoDockZoneSizes = {
    leftPx: clamp(overrides?.sizes?.leftPx ?? DEFAULT_DOCK_ZONE_SIZES.leftPx, DOCK_ZONE_BOUNDS.left.min, DOCK_ZONE_BOUNDS.left.max),
    rightPx: clamp(overrides?.sizes?.rightPx ?? DEFAULT_DOCK_ZONE_SIZES.rightPx, DOCK_ZONE_BOUNDS.right.min, DOCK_ZONE_BOUNDS.right.max),
    bottomPx: clamp(overrides?.sizes?.bottomPx ?? DEFAULT_DOCK_ZONE_SIZES.bottomPx, DOCK_ZONE_BOUNDS.bottom.min, DOCK_ZONE_BOUNDS.bottom.max),
  };
  const collapsed: KidoDockZoneCollapsed = {
    left: Boolean(overrides?.collapsed?.left ?? false),
    right: Boolean(overrides?.collapsed?.right ?? false),
    bottom: Boolean(overrides?.collapsed?.bottom ?? false),
  };
  const activePanelByZone = normalizeActivePanels(clonedPanels, overrides?.activePanelByZone ?? {});
  return {
    version: 1,
    panels: clonedPanels,
    sizes,
    collapsed,
    activePanelByZone,
  };
}

export function movePanelToZone(
  layout: KidoDockLayoutState,
  panelId: string,
  targetZone: KidoDockZone
): KidoDockLayoutState {
  const existing = layout.panels.find((p) => p.id === panelId);
  if (!existing) return layout;

  const maxOrderInTarget = layout.panels
    .filter((p) => p.zone === targetZone && p.id !== panelId)
    .reduce((max, p) => Math.max(max, p.order), -1);

  const nextPanels = layout.panels.map((p) =>
    p.id === panelId ? { ...p, zone: targetZone, order: maxOrderInTarget + 1 } : { ...p }
  );

  const nextCollapsed: KidoDockZoneCollapsed = {
    ...layout.collapsed,
    ...(targetZone !== "main" ? { [targetZone]: false } : {}),
  };

  const nextActive = normalizeActivePanels(nextPanels, {
    ...layout.activePanelByZone,
    [targetZone]: panelId,
  });

  return {
    ...layout,
    panels: nextPanels,
    collapsed: nextCollapsed,
    activePanelByZone: nextActive,
  };
}

export function setActivePanel(
  layout: KidoDockLayoutState,
  zone: KidoDockZone,
  panelId: string
): KidoDockLayoutState {
  const panel = layout.panels.find((p) => p.id === panelId && p.zone === zone);
  if (!panel) return layout;
  const nextCollapsed: KidoDockZoneCollapsed = {
    ...layout.collapsed,
    ...(zone !== "main" ? { [zone]: false } : {}),
  };
  return {
    ...layout,
    collapsed: nextCollapsed,
    activePanelByZone: {
      ...layout.activePanelByZone,
      [zone]: panelId,
    },
  };
}

export function toggleZoneCollapsed(
  layout: KidoDockLayoutState,
  zone: KidoResizableDockZone,
  force?: boolean
): KidoDockLayoutState {
  const nextVal = force === undefined ? !layout.collapsed[zone] : Boolean(force);
  if (layout.collapsed[zone] === nextVal) return layout;
  return {
    ...layout,
    collapsed: {
      ...layout.collapsed,
      [zone]: nextVal,
    },
  };
}

export function resizeZone(
  layout: KidoDockLayoutState,
  zone: KidoResizableDockZone,
  px: number
): KidoDockLayoutState {
  const bounds = DOCK_ZONE_BOUNDS[zone];
  const clamped = clamp(px, bounds.min, bounds.max);
  const key = zone === "left" ? "leftPx" : zone === "right" ? "rightPx" : "bottomPx";
  if (layout.sizes[key] === clamped) return layout;
  return {
    ...layout,
    sizes: {
      ...layout.sizes,
      [key]: clamped,
    },
  };
}

export function serializeDockLayout(layout: KidoDockLayoutState): string {
  return JSON.stringify(layout);
}

export function deserializeDockLayout(
  json: string,
  fallback: KidoDockLayoutState
): KidoDockLayoutState {
  try {
    const raw = JSON.parse(json) as unknown;
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
      return fallback;
    }
    const obj = raw as Record<string, unknown>;
    const rawPanels = Array.isArray(obj.panels) ? obj.panels : [];
    const byId = new Map<string, { zone: KidoDockZone; order: number }>();
    for (const item of rawPanels) {
      if (typeof item !== "object" || item === null) continue;
      const rec = item as Record<string, unknown>;
      if (typeof rec.id === "string" && isValidZone(rec.zone)) {
        const order = typeof rec.order === "number" && Number.isFinite(rec.order) ? rec.order : 0;
        byId.set(rec.id, { zone: rec.zone, order });
      }
    }

    // Reconcile against fallback panels so newly added panels are preserved and unknown ones dropped
    const mergedPanels: KidoDockPanel[] = fallback.panels.map((fb) => {
      const saved = byId.get(fb.id);
      return saved ? { ...fb, zone: saved.zone, order: saved.order } : { ...fb };
    });

    const rawSizes =
      typeof obj.sizes === "object" && obj.sizes !== null ? (obj.sizes as Record<string, unknown>) : {};
    const rawCollapsed =
      typeof obj.collapsed === "object" && obj.collapsed !== null
        ? (obj.collapsed as Record<string, unknown>)
        : {};
    const rawActive =
      typeof obj.activePanelByZone === "object" && obj.activePanelByZone !== null
        ? (obj.activePanelByZone as Record<string, unknown>)
        : {};

    return createDockLayout(mergedPanels, {
      sizes: {
        leftPx: typeof rawSizes.leftPx === "number" ? rawSizes.leftPx : fallback.sizes.leftPx,
        rightPx: typeof rawSizes.rightPx === "number" ? rawSizes.rightPx : fallback.sizes.rightPx,
        bottomPx: typeof rawSizes.bottomPx === "number" ? rawSizes.bottomPx : fallback.sizes.bottomPx,
      },
      collapsed: {
        left: typeof rawCollapsed.left === "boolean" ? rawCollapsed.left : fallback.collapsed.left,
        right: typeof rawCollapsed.right === "boolean" ? rawCollapsed.right : fallback.collapsed.right,
        bottom: typeof rawCollapsed.bottom === "boolean" ? rawCollapsed.bottom : fallback.collapsed.bottom,
      },
      activePanelByZone: {
        left: typeof rawActive.left === "string" ? rawActive.left : fallback.activePanelByZone.left,
        main: typeof rawActive.main === "string" ? rawActive.main : fallback.activePanelByZone.main,
        right: typeof rawActive.right === "string" ? rawActive.right : fallback.activePanelByZone.right,
        bottom: typeof rawActive.bottom === "string" ? rawActive.bottom : fallback.activePanelByZone.bottom,
      },
    });
  } catch {
    return fallback;
  }
}

export function loadDockLayoutFromStorage(
  storageKey: string,
  fallback: KidoDockLayoutState
): KidoDockLayoutState {
  try {
    const storage = (globalThis as { localStorage?: Storage }).localStorage;
    if (!storage) return fallback;
    const saved = storage.getItem(storageKey);
    if (!saved) return fallback;
    return deserializeDockLayout(saved, fallback);
  } catch {
    return fallback;
  }
}

export function saveDockLayoutToStorage(
  storageKey: string,
  layout: KidoDockLayoutState
): void {
  try {
    const storage = (globalThis as { localStorage?: Storage }).localStorage;
    if (!storage) return;
    storage.setItem(storageKey, serializeDockLayout(layout));
  } catch {
    // Ignore quota/private-mode storage errors
  }
}
