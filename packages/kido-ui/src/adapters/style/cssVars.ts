import type { KidoSlotStyle, KidoStyleAdapter, KidoStyleRequest } from "../../core/types.js";

function cx(...parts: Array<string | false | undefined | null>): string {
  return parts.filter(Boolean).join(" ");
}

/**
 * Semantic CSS Variables Style Adapter.
 * Emits semantic kido-* class names backed by --kido-* CSS custom properties
 * (matching NES's existing CSS variable architecture in games/never-ending-story/src/modules/theme/).
 */
export const cssVarsStyleAdapter: KidoStyleAdapter = {
  id: "css-vars",
  name: "CSS Variables",
  framework: "css-custom-properties",

  resolve(req: KidoStyleRequest): KidoSlotStyle {
    const { component, slot, variant = "default", size = "md", density, state, props } = req;
    const densityCls = `kido-density--${density}`;
    const disabledCls = state?.disabled ? "kido-is-disabled" : "";
    const checkedCls = state?.checked ? "kido-is-checked" : "";

    const base = slot === "root" ? `kido-${component}` : `kido-${component}__${slot}`;

    switch (component) {
      case "stack": {
        const dir = props?.direction === "horizontal" ? "horizontal" : "vertical";
        const align = typeof props?.align === "string" ? props.align : "stretch";
        const justify = typeof props?.justify === "string" ? props.justify : "start";
        return {
          className: cx(
            base,
            `kido-stack--${dir}`,
            `kido-align--${align}`,
            `kido-justify--${justify}`,
            densityCls
          ),
        };
      }
      case "grid": {
        const cols = Number(props?.columns ?? 2);
        return {
          className: cx(base, `kido-grid--cols-${cols}`, densityCls),
        };
      }
      case "heading": {
        const level = Number(props?.level ?? 2);
        return {
          className: cx(base, `kido-heading--h${level}`, densityCls),
        };
      }
      case "panel":
      case "text":
      case "button":
      case "badge": {
        return {
          className: cx(
            base,
            slot === "root" && `kido-${component}--${variant}`,
            slot === "root" && component === "button" && `kido-size--${size}`,
            densityCls,
            disabledCls
          ),
        };
      }
      case "toggle": {
        return {
          className: cx(base, densityCls, disabledCls, checkedCls),
        };
      }
      default: {
        return {
          className: cx(base, densityCls, disabledCls),
        };
      }
    }
  },
};
