import { describe, expect, it } from "vitest";
import {
  createDockLayout,
  deserializeDockLayout,
  getZonePanels,
  movePanelToZone,
  resizeZone,
  serializeDockLayout,
  setActivePanel,
  toggleZoneCollapsed,
  type KidoDockPanel,
} from "../src/core/index.js";

const SAMPLE_PANELS: KidoDockPanel[] = [
  { id: "tree", title: "Tree", zone: "left", order: 0 },
  { id: "preview", title: "Preview", zone: "main", order: 0 },
  { id: "inspector", title: "Inspector", zone: "right", order: 0 },
  { id: "code", title: "Code", zone: "bottom", order: 0 },
];

describe("Kido UI dock-layout (4-Zone Workbench Shell)", () => {
  it("initializes 4 zones with default sizes and active panels", () => {
    const layout = createDockLayout(SAMPLE_PANELS);
    expect(layout.activePanelByZone).toEqual({
      left: "tree",
      main: "preview",
      right: "inspector",
      bottom: "code",
    });
    expect(layout.collapsed).toEqual({ left: false, right: false, bottom: false });
    expect(getZonePanels(layout, "left").map((p) => p.id)).toEqual(["tree"]);
  });

  it("moves panels between zones, uncollapses target, and updates active tabs", () => {
    let layout = createDockLayout(SAMPLE_PANELS, { collapsed: { left: true } });
    layout = movePanelToZone(layout, "inspector", "left");
    expect(getZonePanels(layout, "left").map((p) => p.id)).toEqual(["tree", "inspector"]);
    expect(getZonePanels(layout, "right")).toHaveLength(0);
    expect(layout.activePanelByZone.left).toBe("inspector");
    expect(layout.activePanelByZone.right).toBeNull();
    expect(layout.collapsed.left).toBe(false);

    layout = setActivePanel(layout, "left", "tree");
    expect(layout.activePanelByZone.left).toBe("tree");
  });

  it("toggles zone collapse and clamps zone resize bounds", () => {
    let layout = createDockLayout(SAMPLE_PANELS);
    layout = toggleZoneCollapsed(layout, "bottom");
    expect(layout.collapsed.bottom).toBe(true);
    layout = toggleZoneCollapsed(layout, "bottom", false);
    expect(layout.collapsed.bottom).toBe(false);

    layout = resizeZone(layout, "left", 9999);
    expect(layout.sizes.leftPx).toBe(540);
    layout = resizeZone(layout, "left", 10);
    expect(layout.sizes.leftPx).toBe(180);
    layout = resizeZone(layout, "bottom", 300);
    expect(layout.sizes.bottomPx).toBe(300);
  });

  it("serializes and deserializes safely with fallback reconciliation", () => {
    const fallback = createDockLayout(SAMPLE_PANELS);
    let customized = movePanelToZone(fallback, "code", "right");
    customized = resizeZone(customized, "right", 420);
    customized = toggleZoneCollapsed(customized, "left", true);

    const json = serializeDockLayout(customized);
    const restored = deserializeDockLayout(json, fallback);
    expect(restored.sizes.rightPx).toBe(420);
    expect(restored.collapsed.left).toBe(true);
    expect(getZonePanels(restored, "right").map((p) => p.id)).toEqual(["inspector", "code"]);

    // Corrupt JSON falls back cleanly
    expect(deserializeDockLayout("{not-json", fallback)).toEqual(fallback);
  });
});
