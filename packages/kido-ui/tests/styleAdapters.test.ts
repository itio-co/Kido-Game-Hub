import { describe, expect, it } from "vitest";
import { resolveTokens } from "../src/core/index.js";
import {
  cssVarsStyleAdapter,
  kidoTailwindPreset,
  tailwindStyleAdapter,
} from "../src/adapters/style/index.js";
import { kidoDefaultTheme, nesTheme } from "../src/themes/index.js";

describe("Style Adapters & Theme Token Generation", () => {
  it("tailwindStyleAdapter resolves token-backed Tailwind utility classes for variants and density", () => {
    const compactBtn = tailwindStyleAdapter.resolve({
      component: "button",
      slot: "root",
      variant: "primary",
      size: "md",
      density: "compact",
    });
    const comfortableBtn = tailwindStyleAdapter.resolve({
      component: "button",
      slot: "root",
      variant: "primary",
      size: "md",
      density: "comfortable",
    });
    const disabledBtn = tailwindStyleAdapter.resolve({
      component: "button",
      slot: "root",
      variant: "danger",
      size: "sm",
      density: "compact",
      state: { disabled: true },
    });

    expect(compactBtn.className).toContain("h-8");
    expect(compactBtn.className).toContain("bg-[var(--kido-bg-accent)]");
    expect(comfortableBtn.className).toContain("h-10");
    expect(disabledBtn.className).toContain("opacity-45");
    expect(kidoTailwindPreset.theme.extend.colors.kido.accent).toBe("var(--kido-bg-accent)");
  });

  it("cssVarsStyleAdapter emits semantic kido-* classes with density and state modifiers", () => {
    const btn = cssVarsStyleAdapter.resolve({
      component: "button",
      slot: "root",
      variant: "primary",
      size: "md",
      density: "comfortable",
      state: { disabled: false },
    });
    const toggleTrack = cssVarsStyleAdapter.resolve({
      component: "toggle",
      slot: "track",
      density: "compact",
      state: { checked: true },
    });

    expect(btn.className).toContain("kido-button");
    expect(btn.className).toContain("kido-button--primary");
    expect(btn.className).toContain("kido-density--comfortable");
    expect(toggleTrack.className).toContain("kido-toggle__track");
    expect(toggleTrack.className).toContain("kido-is-checked");
  });

  it("resolves 4-layer tokens & --kido-* CSS custom properties for kidoDefaultTheme and nesTheme", () => {
    const defaultCompact = resolveTokens(kidoDefaultTheme, "compact");
    const nesComfortable = resolveTokens(nesTheme, "comfortable");

    expect(defaultCompact.cssVars["--kido-bg-canvas"]).toBe("#f8fafc");
    expect(defaultCompact.cssVars["--kido-bg-accent"]).toBe("#4f46e5");
    expect(defaultCompact.cssVars["--kido-density"]).toBe("compact");

    expect(nesComfortable.cssVars["--kido-bg-canvas"]).toBe("#e9d7b8");
    expect(nesComfortable.cssVars["--kido-bg-surface"]).toBe("#fff8ea");
    expect(nesComfortable.cssVars["--kido-bg-accent"]).toBe("#6b3f22");
    expect(nesComfortable.cssVars["--kido-text-primary"]).toBe("#2a1c12");
    expect(nesComfortable.cssVars["--kido-comp-border-width"]).toBe("2px");
    expect(nesComfortable.cssVars["--kido-density"]).toBe("comfortable");
  });
});
