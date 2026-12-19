import {
  createKidoRendererEngine,
  cssVarsStyleAdapter,
  kidoDefaultTheme,
  tailwindStyleAdapter,
  type KidoActionEvent,
  type KidoRendererEngine,
} from "@itio/kido-ui";
import uiSchema from "./profile.ui.yaml?raw";
import data from "./profile.data.yaml?raw";
import dataSchema from "./profile.schema.yaml?raw";

export type ExampleStyleAdapterId = "css-vars" | "tailwind";

export const exampleAdapters = {
  "css-vars": cssVarsStyleAdapter,
  tailwind: tailwindStyleAdapter,
} as const;

/** Create the KidoRendererEngine for the shared profile scenario (same inputs in every example). */
export function createExampleEngine(): KidoRendererEngine {
  const engine = createKidoRendererEngine({
    document: { uiSchema, data, dataSchema },
    theme: kidoDefaultTheme,
    styleAdapter: cssVarsStyleAdapter,
    onAction: (event, eng) => handleExampleAction(event, eng),
  });
  return engine;
}

const INITIAL_DATA = data;

/** Example host-side action handlers shared by all three frameworks. */
export function handleExampleAction(event: KidoActionEvent, engine: KidoRendererEngine): void {
  if (event.type === "saveProfile") {
    const snap = engine.getSnapshot();
    const name = (snap.data.profile as Record<string, unknown> | undefined)?.name ?? "";
    engine.setValue(
      "statusMessage",
      snap.valid ? `Saved profile for ${String(name)}.` : "Cannot save: fix validation errors first.",
    );
  } else if (event.type === "resetProfile") {
    engine.setData(INITIAL_DATA);
    engine.setValue("statusMessage", "Profile reset to the original data.");
  }
}

export function formatAction(event: KidoActionEvent): string {
  const payload = event.payload === undefined ? "" : " " + JSON.stringify(event.payload);
  return `${event.type} · ${event.nodeId}${payload}`;
}

export function prettyJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}
