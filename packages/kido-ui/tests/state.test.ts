import { describe, expect, it } from "vitest";
import { evaluateDependsOn, getByPath, setByPath } from "../src/core/index.js";

describe("Headless bind & dependsOn state engine", () => {
  it("reads and immutably writes nested dot paths", () => {
    const initial = { profile: { name: "Mali", role: "editor" }, count: 1 };
    expect(getByPath(initial, "profile.name")).toBe("Mali");

    const updated = setByPath(initial, "profile.role", "admin");
    expect(getByPath(updated, "profile.role")).toBe("admin");
    expect(getByPath(initial, "profile.role")).toBe("editor");
    expect(updated).not.toBe(initial);
  });

  it("evaluates visibleWhen and enabledWhen with equals, in, truthy, falsy, and match=any", () => {
    const state = {
      profile: { role: "admin", readOnly: false, tier: "pro" },
      flags: { godMode: true },
    };

    expect(
      evaluateDependsOn(state, {
        visibleWhen: { path: "profile.role", equals: "admin" },
        enabledWhen: { path: "profile.readOnly", falsy: true },
      })
    ).toEqual({ visible: true, enabled: true });

    expect(
      evaluateDependsOn(state, {
        visibleWhen: { path: "profile.role", in: ["viewer", "guest"] },
        enabledWhen: { path: "flags.godMode", truthy: true },
      })
    ).toEqual({ visible: false, enabled: true });

    expect(
      evaluateDependsOn(state, {
        match: "any",
        visibleWhen: [
          { path: "profile.role", equals: "guest" },
          { path: "profile.tier", equals: "pro" },
        ],
      })
    ).toEqual({ visible: true, enabled: true });
  });
});
