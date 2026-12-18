import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  createDefaultComponentRegistry,
  parseKidoData,
  parseKidoDataSchema,
  parseKidoSchema,
  validateKidoData,
} from "../src/core/index.js";

const SCENARIO_IDS = [
  // Kido UI / Enterprise (6)
  "admin-user-profile",
  "erp-purchase-order",
  "erp-vendor-directory",
  "erp-invoice-wizard",
  "saas-billing-settings",
  "hr-employee-onboarding",
  "crm-support-desk",
  "ops-kpi-dashboard",
  // NES Game (5)
  "nes-inspector",
  "nes-character-sheet",
  "nes-game-dialogue-choice",
  "nes-game-shop-craft",
  "nes-game-settings-audio",
  // NES Admin (3)
  "nes-admin-wish-grant",
  "nes-admin-case-publisher",
  "nes-admin-player-inspector",
] as const;

const schemasDir = path.resolve(import.meta.dirname, "../demo/schemas");

describe("Demo Scenarios (all 16 YAML trios)", () => {
  const registry = createDefaultComponentRegistry();

  it("includes all 16 scenarios across Kido UI / Enterprise, NES Game, and NES Admin", () => {
    expect(SCENARIO_IDS).toHaveLength(16);
  });

  for (const id of SCENARIO_IDS) {
    it(`parses and validates ${id} (.ui.yaml + .data.yaml + .schema.yaml)`, () => {
      const uiRaw = readFileSync(path.join(schemasDir, `${id}.ui.yaml`), "utf8");
      const dataRaw = readFileSync(path.join(schemasDir, `${id}.data.yaml`), "utf8");
      const schemaRaw = readFileSync(path.join(schemasDir, `${id}.schema.yaml`), "utf8");

      const uiDoc = parseKidoSchema(uiRaw, registry);
      expect(uiDoc.schema).toBe("kido-ui/0.1");
      expect(uiDoc.root.id).toBeTruthy();

      const dataObj = parseKidoData(dataRaw);
      const dataSchema = parseKidoDataSchema(schemaRaw);
      const result = validateKidoData(dataObj, dataSchema);
      expect(result.errors).toEqual([]);
      expect(result.valid).toBe(true);
    });
  }
});
