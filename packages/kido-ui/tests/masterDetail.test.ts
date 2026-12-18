import { describe, expect, it } from "vitest";
import {
  clampSplitRatio,
  closeMobileDetail,
  createMasterDetailState,
  filterMasterItems,
  resolveSelectedMasterItem,
  selectMasterItem,
  setMasterFilter,
  setMasterSplitRatio,
} from "../src/core/index.js";

const ITEMS = [
  { code: "V1", name: "Siam Logistics", region: "Bangkok" },
  { code: "V2", name: "Nordic Cloud", region: "Stockholm" },
  { code: "V3", name: "Pacific Components", region: "Singapore" },
];

describe("masterDetail pure-TS helpers", () => {
  it("clamps split ratios within safe bounds", () => {
    expect(clampSplitRatio(0.05)).toBe(0.2);
    expect(clampSplitRatio(0.95)).toBe(0.7);
    expect(clampSplitRatio(0.4)).toBe(0.4);
    expect(clampSplitRatio(Number.NaN)).toBe(0.35);
  });

  it("filters master items across all or specified fields", () => {
    expect(filterMasterItems(ITEMS, "stockholm").map((i) => i.code)).toEqual(["V2"]);
    expect(filterMasterItems(ITEMS, "bangkok", ["name"])).toEqual([]);
    expect(filterMasterItems(ITEMS, "siam", ["name"]).map((i) => i.code)).toEqual(["V1"]);
  });

  it("resolves selected item or falls back to the first visible item", () => {
    const exact = resolveSelectedMasterItem(ITEMS, "V2", "code");
    expect(exact.key).toBe("V2");
    expect(exact.item?.name).toBe("Nordic Cloud");

    const fallback = resolveSelectedMasterItem(ITEMS, "MISSING", "code");
    expect(fallback.key).toBe("V1");

    const empty = resolveSelectedMasterItem([], "V1", "code");
    expect(empty).toEqual({ item: null, key: null });
  });

  it("updates selection, filter, split ratio, and mobile detail visibility immutably", () => {
    let state = createMasterDetailState();
    state = selectMasterItem(state, "V3");
    expect(state.selectedKey).toBe("V3");
    expect(state.detailOpenMobile).toBe(true);

    state = setMasterFilter(state, "cloud");
    expect(state.filter).toBe("cloud");

    state = setMasterSplitRatio(state, 0.5);
    expect(state.splitRatio).toBe(0.5);

    state = closeMobileDetail(state);
    expect(state.detailOpenMobile).toBe(false);
  });
});
