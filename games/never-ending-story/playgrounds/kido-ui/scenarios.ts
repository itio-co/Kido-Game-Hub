import type { KidoDensity } from "@itio/kido-ui";

import adminUi from "./schemas/admin-user-profile.ui.yaml?raw";
import adminData from "./schemas/admin-user-profile.data.yaml?raw";
import adminSchema from "./schemas/admin-user-profile.schema.yaml?raw";

import erpUi from "./schemas/erp-purchase-order.ui.yaml?raw";
import erpData from "./schemas/erp-purchase-order.data.yaml?raw";
import erpSchema from "./schemas/erp-purchase-order.schema.yaml?raw";

import vendorUi from "./schemas/erp-vendor-directory.ui.yaml?raw";
import vendorData from "./schemas/erp-vendor-directory.data.yaml?raw";
import vendorSchema from "./schemas/erp-vendor-directory.schema.yaml?raw";

import invoiceWizUi from "./schemas/erp-invoice-wizard.ui.yaml?raw";
import invoiceWizData from "./schemas/erp-invoice-wizard.data.yaml?raw";
import invoiceWizSchema from "./schemas/erp-invoice-wizard.schema.yaml?raw";

import saasUi from "./schemas/saas-billing-settings.ui.yaml?raw";
import saasData from "./schemas/saas-billing-settings.data.yaml?raw";
import saasSchema from "./schemas/saas-billing-settings.schema.yaml?raw";

import hrUi from "./schemas/hr-employee-onboarding.ui.yaml?raw";
import hrData from "./schemas/hr-employee-onboarding.data.yaml?raw";
import hrSchema from "./schemas/hr-employee-onboarding.schema.yaml?raw";

import crmUi from "./schemas/crm-support-desk.ui.yaml?raw";
import crmData from "./schemas/crm-support-desk.data.yaml?raw";
import crmSchema from "./schemas/crm-support-desk.schema.yaml?raw";

import opsUi from "./schemas/ops-kpi-dashboard.ui.yaml?raw";
import opsData from "./schemas/ops-kpi-dashboard.data.yaml?raw";
import opsSchema from "./schemas/ops-kpi-dashboard.schema.yaml?raw";

import nesInspectorUi from "./schemas/nes-inspector.ui.yaml?raw";
import nesInspectorData from "./schemas/nes-inspector.data.yaml?raw";
import nesInspectorSchema from "./schemas/nes-inspector.schema.yaml?raw";

import nesCharUi from "./schemas/nes-character-sheet.ui.yaml?raw";
import nesCharData from "./schemas/nes-character-sheet.data.yaml?raw";
import nesCharSchema from "./schemas/nes-character-sheet.schema.yaml?raw";

import nesDlgUi from "./schemas/nes-game-dialogue-choice.ui.yaml?raw";
import nesDlgData from "./schemas/nes-game-dialogue-choice.data.yaml?raw";
import nesDlgSchema from "./schemas/nes-game-dialogue-choice.schema.yaml?raw";

import nesShopUi from "./schemas/nes-game-shop-craft.ui.yaml?raw";
import nesShopData from "./schemas/nes-game-shop-craft.data.yaml?raw";
import nesShopSchema from "./schemas/nes-game-shop-craft.schema.yaml?raw";

import nesSetUi from "./schemas/nes-game-settings-audio.ui.yaml?raw";
import nesSetData from "./schemas/nes-game-settings-audio.data.yaml?raw";
import nesSetSchema from "./schemas/nes-game-settings-audio.schema.yaml?raw";

import nesWishUi from "./schemas/nes-admin-wish-grant.ui.yaml?raw";
import nesWishData from "./schemas/nes-admin-wish-grant.data.yaml?raw";
import nesWishSchema from "./schemas/nes-admin-wish-grant.schema.yaml?raw";

import nesPubUi from "./schemas/nes-admin-case-publisher.ui.yaml?raw";
import nesPubData from "./schemas/nes-admin-case-publisher.data.yaml?raw";
import nesPubSchema from "./schemas/nes-admin-case-publisher.schema.yaml?raw";

import nesDbgUi from "./schemas/nes-admin-player-inspector.ui.yaml?raw";
import nesDbgData from "./schemas/nes-admin-player-inspector.data.yaml?raw";
import nesDbgSchema from "./schemas/nes-admin-player-inspector.schema.yaml?raw";

export type ScenarioCategory = "Kido UI / Enterprise" | "NES Game" | "NES Admin";

export interface DemoScenario {
  id: string;
  label: string;
  category: ScenarioCategory;
  defaultStyle: "tailwind" | "css-vars";
  defaultTheme: "kido-default" | "nes-parchment";
  defaultDensity: KidoDensity;
  ui: string;
  data: string;
  schema: string;
}

export const SCENARIO_CATEGORIES: readonly ScenarioCategory[] = [
  "Kido UI / Enterprise",
  "NES Game",
  "NES Admin",
];

export const DEMO_SCENARIOS: readonly DemoScenario[] = [
  // Kido UI / Enterprise (6)
  {
    id: "admin-user-profile",
    label: "Admin Tool — User Directory & Profile",
    category: "Kido UI / Enterprise",
    defaultStyle: "tailwind",
    defaultTheme: "kido-default",
    defaultDensity: "compact",
    ui: adminUi,
    data: adminData,
    schema: adminSchema,
  },
  {
    id: "erp-purchase-order",
    label: "ERP — Purchase Order & Approval",
    category: "Kido UI / Enterprise",
    defaultStyle: "tailwind",
    defaultTheme: "kido-default",
    defaultDensity: "compact",
    ui: erpUi,
    data: erpData,
    schema: erpSchema,
  },
  {
    id: "erp-vendor-directory",
    label: "ERP — Vendor Directory & Master-Detail",
    category: "Kido UI / Enterprise",
    defaultStyle: "tailwind",
    defaultTheme: "kido-default",
    defaultDensity: "compact",
    ui: vendorUi,
    data: vendorData,
    schema: vendorSchema,
  },
  {
    id: "erp-invoice-wizard",
    label: "ERP — Invoice & Expense Wizard",
    category: "Kido UI / Enterprise",
    defaultStyle: "tailwind",
    defaultTheme: "kido-default",
    defaultDensity: "comfortable",
    ui: invoiceWizUi,
    data: invoiceWizData,
    schema: invoiceWizSchema,
  },
  {
    id: "saas-billing-settings",
    label: "SaaS — Billing & Subscription Settings",
    category: "Kido UI / Enterprise",
    defaultStyle: "tailwind",
    defaultTheme: "kido-default",
    defaultDensity: "compact",
    ui: saasUi,
    data: saasData,
    schema: saasSchema,
  },
  {
    id: "hr-employee-onboarding",
    label: "HR — Multi-Section Employee Onboarding",
    category: "Kido UI / Enterprise",
    defaultStyle: "tailwind",
    defaultTheme: "kido-default",
    defaultDensity: "comfortable",
    ui: hrUi,
    data: hrData,
    schema: hrSchema,
  },
  {
    id: "crm-support-desk",
    label: "CRM — Support Ticket Triage Desk",
    category: "Kido UI / Enterprise",
    defaultStyle: "tailwind",
    defaultTheme: "kido-default",
    defaultDensity: "compact",
    ui: crmUi,
    data: crmData,
    schema: crmSchema,
  },
  {
    id: "ops-kpi-dashboard",
    label: "Analytics — KPI & Operations Dashboard",
    category: "Kido UI / Enterprise",
    defaultStyle: "tailwind",
    defaultTheme: "kido-default",
    defaultDensity: "compact",
    ui: opsUi,
    data: opsData,
    schema: opsSchema,
  },

  // NES Game (5)
  {
    id: "nes-inspector",
    label: "NES Game — Case & Inventory Inspector",
    category: "NES Game",
    defaultStyle: "css-vars",
    defaultTheme: "nes-parchment",
    defaultDensity: "comfortable",
    ui: nesInspectorUi,
    data: nesInspectorData,
    schema: nesInspectorSchema,
  },
  {
    id: "nes-character-sheet",
    label: "NES Game — Character Sheet & Quest Log",
    category: "NES Game",
    defaultStyle: "css-vars",
    defaultTheme: "nes-parchment",
    defaultDensity: "comfortable",
    ui: nesCharUi,
    data: nesCharData,
    schema: nesCharSchema,
  },
  {
    id: "nes-game-dialogue-choice",
    label: "NES Game — Story Dialogue & Choices",
    category: "NES Game",
    defaultStyle: "css-vars",
    defaultTheme: "nes-parchment",
    defaultDensity: "comfortable",
    ui: nesDlgUi,
    data: nesDlgData,
    schema: nesDlgSchema,
  },
  {
    id: "nes-game-shop-craft",
    label: "NES Game — Market & Crafting Bench",
    category: "NES Game",
    defaultStyle: "css-vars",
    defaultTheme: "nes-parchment",
    defaultDensity: "comfortable",
    ui: nesShopUi,
    data: nesShopData,
    schema: nesShopSchema,
  },
  {
    id: "nes-game-settings-audio",
    label: "NES Game — Player Settings & Audio",
    category: "NES Game",
    defaultStyle: "css-vars",
    defaultTheme: "nes-parchment",
    defaultDensity: "comfortable",
    ui: nesSetUi,
    data: nesSetData,
    schema: nesSetSchema,
  },

  // NES Admin (3)
  {
    id: "nes-admin-wish-grant",
    label: "NES Admin — Grant-a-Wish Queue",
    category: "NES Admin",
    defaultStyle: "css-vars",
    defaultTheme: "nes-parchment",
    defaultDensity: "compact",
    ui: nesWishUi,
    data: nesWishData,
    schema: nesWishSchema,
  },
  {
    id: "nes-admin-case-publisher",
    label: "NES Admin — Case Release & Feature Flags",
    category: "NES Admin",
    defaultStyle: "css-vars",
    defaultTheme: "nes-parchment",
    defaultDensity: "compact",
    ui: nesPubUi,
    data: nesPubData,
    schema: nesPubSchema,
  },
  {
    id: "nes-admin-player-inspector",
    label: "NES Admin — Player & Inventory Debugger",
    category: "NES Admin",
    defaultStyle: "css-vars",
    defaultTheme: "nes-parchment",
    defaultDensity: "compact",
    ui: nesDbgUi,
    data: nesDbgData,
    schema: nesDbgSchema,
  },
];

export function getScenarioById(id: string): DemoScenario {
  return DEMO_SCENARIOS.find((s) => s.id === id) ?? DEMO_SCENARIOS[0];
}

export function resolveInitialScenarioId(params: URLSearchParams): string {
  const scenarioParam = params.get("scenario");
  if (scenarioParam && DEMO_SCENARIOS.some((s) => s.id === scenarioParam)) {
    return scenarioParam;
  }
  const pilotParam = params.get("pilot");
  if (pilotParam === "nes") return "nes-inspector";
  if (pilotParam === "admin") return "admin-user-profile";
  return DEMO_SCENARIOS[0].id;
}
