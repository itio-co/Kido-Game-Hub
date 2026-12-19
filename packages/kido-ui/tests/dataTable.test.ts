import { describe, expect, it } from "vitest";
import {
  compareCellValues,
  createDataTableState,
  cycleSortDirection,
  filterDataTableRows,
  getRowKeyValue,
  isRowSelected,
  paginateDataTableRows,
  processDataTableRows,
  sortDataTableRows,
  toggleDataTableSort,
  toggleRowSelection,
  toggleSelectAllRows,
} from "../src/core/index.js";

const SAMPLE_ROWS = [
  { id: "V1", name: "Siam Logistics", spend: 420000, region: "APAC", active: true },
  { id: "V2", name: "Alpine Robotics", spend: 640000, region: "EMEA", active: true },
  { id: "V3", name: "Apex Packaging", spend: 92000, region: "NA", active: false },
  { id: "V4", name: "Nordic Cloud", spend: 315000, region: "EMEA", active: true },
  { id: "V5", name: "Mekong Cold Chain", spend: 185000, region: "APAC", active: true },
];

describe("dataTable pure-TS helpers", () => {
  it("cycles sort directions none -> asc -> desc -> none and switches columns cleanly", () => {
    expect(cycleSortDirection("none")).toBe("asc");
    expect(cycleSortDirection("asc")).toBe("desc");
    expect(cycleSortDirection("desc")).toBe("none");

    let sort = toggleDataTableSort({ key: null, direction: "none" }, "spend");
    expect(sort).toEqual({ key: "spend", direction: "asc" });
    sort = toggleDataTableSort(sort, "spend");
    expect(sort).toEqual({ key: "spend", direction: "desc" });
    sort = toggleDataTableSort(sort, "spend");
    expect(sort).toEqual({ key: null, direction: "none" });
    sort = toggleDataTableSort({ key: "spend", direction: "desc" }, "name");
    expect(sort).toEqual({ key: "name", direction: "asc" });
  });

  it("sorts numeric, locale string, boolean, and empty values accurately", () => {
    const bySpendAsc = sortDataTableRows(SAMPLE_ROWS, { key: "spend", direction: "asc" });
    expect(bySpendAsc.map((r) => r.id)).toEqual(["V3", "V5", "V4", "V1", "V2"]);

    const bySpendDesc = sortDataTableRows(SAMPLE_ROWS, { key: "spend", direction: "desc" });
    expect(bySpendDesc.map((r) => r.id)).toEqual(["V2", "V1", "V4", "V5", "V3"]);

    const byNameAsc = sortDataTableRows(SAMPLE_ROWS, { key: "name", direction: "asc" });
    expect(byNameAsc.map((r) => r.name)).toEqual([
      "Alpine Robotics",
      "Apex Packaging",
      "Mekong Cold Chain",
      "Nordic Cloud",
      "Siam Logistics",
    ]);

    expect(compareCellValues(null, "A", "asc")).toBeGreaterThan(0);
    expect(compareCellValues("$1,200", "$250", "asc")).toBeGreaterThan(0);
  });

  it("filters rows by global search and per-column filters", () => {
    expect(filterDataTableRows(SAMPLE_ROWS, "emea").map((r) => r.id)).toEqual(["V2", "V4"]);
    expect(filterDataTableRows(SAMPLE_ROWS, "", { region: "APAC", name: "mekong" }).map((r) => r.id)).toEqual([
      "V5",
    ]);
  });

  it("paginates slices and clamps out-of-range page numbers", () => {
    const p1 = paginateDataTableRows(SAMPLE_ROWS, 1, 2);
    expect(p1.rows.map((r) => r.id)).toEqual(["V1", "V2"]);
    expect(p1.totalPages).toBe(3);
    expect(p1.startIndex).toBe(0);
    expect(p1.endIndex).toBe(2);

    const p99 = paginateDataTableRows(SAMPLE_ROWS, 99, 2);
    expect(p99.page).toBe(3);
    expect(p99.rows.map((r) => r.id)).toEqual(["V5"]);
  });

  it("processes filter + sort + paginate in one pipeline", () => {
    const state = createDataTableState({
      search: "a",
      sort: { key: "spend", direction: "desc" },
      page: 1,
      pageSize: 2,
    });
    const res = processDataTableRows(SAMPLE_ROWS, state);
    expect(res.totalCount).toBe(5);
    expect(res.rows.map((r) => r.id)).toEqual(["V2", "V1"]);
  });

  it("manages single and multi row selection state", () => {
    expect(getRowKeyValue({ code: "X-1" }, "code", 0)).toBe("X-1");
    expect(getRowKeyValue({}, "code", 3)).toBe("3");

    let single = toggleRowSelection([], "V1", "single");
    expect(single).toEqual(["V1"]);
    single = toggleRowSelection(single, "V2", "single");
    expect(single).toEqual(["V2"]);
    single = toggleRowSelection(single, "V2", "single");
    expect(single).toEqual([]);

    let multi = toggleRowSelection([], "V1", "multi");
    multi = toggleRowSelection(multi, "V3", "multi");
    expect(isRowSelected(multi, "V1")).toBe(true);
    expect(multi).toEqual(["V1", "V3"]);

    const all = toggleSelectAllRows(multi, ["V1", "V2", "V3"], "multi");
    expect(all.sort()).toEqual(["V1", "V2", "V3"]);
    const none = toggleSelectAllRows(all, ["V1", "V2", "V3"], "multi");
    expect(none).toEqual([]);
  });
});
