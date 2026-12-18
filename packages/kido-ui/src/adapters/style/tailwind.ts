import type { KidoSlotStyle, KidoStyleAdapter, KidoStyleRequest } from "../../core/types.js";

/**
 * Tailwind v3 JS theme preset wired to --kido-* CSS custom properties.
 */
export const kidoTailwindPreset = {
  theme: {
    extend: {
      colors: {
        kido: {
          canvas: "var(--kido-bg-canvas)",
          surface: "var(--kido-bg-surface)",
          subtle: "var(--kido-bg-surface-subtle)",
          elevated: "var(--kido-bg-surface-elevated)",
          accent: "var(--kido-bg-accent)",
          "accent-hover": "var(--kido-bg-accent-hover)",
          ink: "var(--kido-text-primary)",
          secondary: "var(--kido-text-secondary)",
          muted: "var(--kido-text-muted)",
          "on-accent": "var(--kido-text-on-accent)",
          border: "var(--kido-border-default)",
          "border-strong": "var(--kido-border-strong)",
          danger: "var(--kido-text-danger)",
          success: "var(--kido-text-success)",
          warning: "var(--kido-text-warning)",
          info: "var(--kido-text-info)",
        },
      },
      borderRadius: {
        "kido-sm": "var(--kido-radius-sm)",
        "kido-md": "var(--kido-radius-md)",
        "kido-lg": "var(--kido-radius-lg)",
      },
      boxShadow: {
        "kido-sm": "var(--kido-shadow-sm)",
        "kido-md": "var(--kido-shadow-md)",
      },
    },
  },
} as const;

/**
 * Tailwind v4 @theme snippet wired to --kido-* CSS custom properties.
 */
export const kidoTailwindThemeCss = `@theme {
  --color-kido-canvas: var(--kido-bg-canvas);
  --color-kido-surface: var(--kido-bg-surface);
  --color-kido-subtle: var(--kido-bg-surface-subtle);
  --color-kido-accent: var(--kido-bg-accent);
  --color-kido-ink: var(--kido-text-primary);
  --color-kido-muted: var(--kido-text-muted);
  --color-kido-border: var(--kido-border-default);
  --radius-kido-sm: var(--kido-radius-sm);
  --radius-kido-md: var(--kido-radius-md);
  --radius-kido-lg: var(--kido-radius-lg);
}`;

function cx(...parts: Array<string | false | undefined | null>): string {
  return parts.filter(Boolean).join(" ");
}

/**
 * Tailwind CSS Style Adapter.
 * Maps Kido UI components, slots, variants, sizes, density, and state into
 * Tailwind CSS utility classes backed by --kido-* design tokens.
 */
export const tailwindStyleAdapter: KidoStyleAdapter = {
  id: "tailwind",
  name: "Tailwind CSS",
  framework: "tailwindcss",

  resolve(req: KidoStyleRequest): KidoSlotStyle {
    const { component, slot, variant = "default", size = "md", density, state, props } = req;
    const isCompact = density === "compact";
    const disabled = Boolean(state?.disabled);
    const checked = Boolean(state?.checked);

    switch (component) {
      case "page": {
        if (slot === "root") {
          return {
            className: cx(
              "w-full min-h-full bg-[var(--kido-bg-canvas)] text-[var(--kido-text-primary)] font-[var(--kido-font-body)]",
              isCompact ? "p-4 space-y-3" : "p-6 space-y-5"
            ),
          };
        }
        if (slot === "header") {
          return {
            className: cx(
              "flex flex-wrap items-center justify-between gap-3 border-b border-[var(--kido-border-default)]",
              isCompact ? "pb-3" : "pb-4"
            ),
          };
        }
        if (slot === "title") {
          return {
            className: cx(
              "font-semibold tracking-tight text-[var(--kido-text-primary)]",
              isCompact ? "text-lg" : "text-2xl"
            ),
          };
        }
        if (slot === "subtitle") {
          return {
            className: cx("text-[var(--kido-text-muted)]", isCompact ? "text-xs mt-0.5" : "text-sm mt-1"),
          };
        }
        return { className: cx(isCompact ? "space-y-3" : "space-y-5") };
      }

      case "panel": {
        if (slot === "root") {
          const variantCls =
            variant === "elevated"
              ? "bg-[var(--kido-bg-surface-elevated)] shadow-md border border-[var(--kido-border-strong)]"
              : variant === "muted"
                ? "bg-[var(--kido-bg-surface-subtle)] border border-[var(--kido-border-default)]"
                : "bg-[var(--kido-bg-surface)] shadow-sm border border-[var(--kido-border-default)]";
          return {
            className: cx(
              "rounded-[var(--kido-radius-lg)] overflow-hidden",
              variantCls
            ),
          };
        }
        if (slot === "header") {
          return {
            className: cx(
              "border-b border-[var(--kido-border-default)] bg-[var(--kido-bg-surface-subtle)] flex items-center justify-between gap-2",
              isCompact ? "px-3.5 py-2" : "px-5 py-3.5"
            ),
          };
        }
        if (slot === "title") {
          return {
            className: cx(
              "font-semibold text-[var(--kido-text-primary)]",
              isCompact ? "text-sm" : "text-base"
            ),
          };
        }
        if (slot === "subtitle") {
          return {
            className: cx("text-[var(--kido-text-muted)]", isCompact ? "text-xs" : "text-sm"),
          };
        }
        return { className: cx(isCompact ? "p-3.5 space-y-2.5" : "p-5 space-y-4") };
      }

      case "stack": {
        const isHorizontal = props?.direction === "horizontal";
        const align =
          props?.align === "center"
            ? "items-center"
            : props?.align === "end"
              ? "items-end"
              : props?.align === "start"
                ? "items-start"
                : "items-stretch";
        const justify =
          props?.justify === "between"
            ? "justify-between"
            : props?.justify === "end"
              ? "justify-end"
              : props?.justify === "center"
                ? "justify-center"
                : "justify-start";
        return {
          className: cx(
            "flex",
            isHorizontal ? "flex-row flex-wrap" : "flex-col",
            align,
            justify,
            isCompact ? "gap-2.5" : "gap-4"
          ),
        };
      }

      case "grid": {
        const cols = Number(props?.columns ?? 2);
        const colCls =
          cols === 1
            ? "grid-cols-1"
            : cols === 3
              ? "grid-cols-1 @min-[880px]:grid-cols-3"
              : cols === 4
                ? "grid-cols-1 @min-[880px]:grid-cols-4"
                : "grid-cols-1 @min-[880px]:grid-cols-12";
        return {
          className: cx("grid", colCls, isCompact ? "gap-3" : "gap-5"),
        };
      }

      case "heading": {
        const level = Number(props?.level ?? 2);
        const sizeCls =
          level === 1
            ? isCompact
              ? "text-lg font-bold"
              : "text-2xl font-bold"
            : level === 3
              ? isCompact
                ? "text-xs font-semibold uppercase tracking-wider text-[var(--kido-text-muted)]"
                : "text-sm font-semibold uppercase tracking-wider text-[var(--kido-text-muted)]"
              : isCompact
                ? "text-sm font-semibold"
                : "text-lg font-semibold";
        return { className: cx("text-[var(--kido-text-primary)] tracking-tight", sizeCls) };
      }

      case "text": {
        const tone =
          variant === "muted"
            ? "text-[var(--kido-text-muted)]"
            : variant === "danger"
              ? "text-[var(--kido-text-danger)]"
              : variant === "success"
                ? "text-[var(--kido-text-success)]"
                : "text-[var(--kido-text-secondary)]";
        return {
          className: cx(tone, isCompact ? "text-xs leading-relaxed" : "text-sm leading-relaxed"),
        };
      }

      case "button": {
        const sizeCls =
          size === "sm"
            ? "h-7 px-2.5 text-xs"
            : size === "lg"
              ? "h-11 px-5 text-base"
              : isCompact
                ? "h-8 px-3 text-xs"
                : "h-10 px-4 text-sm";
        const variantCls =
          variant === "secondary"
            ? "bg-[var(--kido-bg-surface-subtle)] text-[var(--kido-text-primary)] border border-[var(--kido-border-strong)] hover:brightness-95"
            : variant === "ghost"
              ? "bg-transparent text-[var(--kido-text-secondary)] hover:bg-[var(--kido-bg-surface-subtle)]"
              : variant === "danger"
                ? "bg-[var(--kido-text-danger)] text-white hover:brightness-95"
                : variant === "success"
                  ? "bg-[var(--kido-text-success)] text-white hover:brightness-95"
                  : "bg-[var(--kido-bg-accent)] text-[var(--kido-text-on-accent)] hover:bg-[var(--kido-bg-accent-hover)] shadow-xs";
        return {
          className: cx(
            "inline-flex items-center justify-center gap-1.5 font-medium rounded-[var(--kido-radius-md)] transition-all cursor-pointer select-none",
            sizeCls,
            variantCls,
            disabled && "opacity-45 pointer-events-none cursor-not-allowed"
          ),
        };
      }

      case "text-input": {
        if (slot === "input") {
          return {
            className: cx(
              "w-full rounded-[var(--kido-radius-md)] border border-[var(--kido-border-strong)] bg-[var(--kido-bg-surface)] text-[var(--kido-text-primary)] placeholder:text-[var(--kido-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--kido-border-accent)] transition-shadow",
              isCompact ? "h-8 px-2.5 text-xs" : "h-10 px-3.5 text-sm",
              disabled && "opacity-55 bg-[var(--kido-bg-surface-subtle)] cursor-not-allowed"
            ),
          };
        }
        return { className: "w-full" };
      }

      case "select": {
        if (slot === "input") {
          return {
            className: cx(
              "w-full rounded-[var(--kido-radius-md)] border border-[var(--kido-border-strong)] bg-[var(--kido-bg-surface)] text-[var(--kido-text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--kido-border-accent)] cursor-pointer",
              isCompact ? "h-8 px-2.5 text-xs" : "h-10 px-3.5 text-sm",
              disabled && "opacity-55 bg-[var(--kido-bg-surface-subtle)] cursor-not-allowed"
            ),
          };
        }
        return { className: "w-full" };
      }

      case "toggle": {
        if (slot === "root") {
          return {
            className: cx(
              "inline-flex items-center gap-2.5 select-none",
              disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"
            ),
          };
        }
        if (slot === "track") {
          return {
            className: cx(
              "relative inline-flex shrink-0 items-center rounded-full transition-colors border border-transparent",
              isCompact ? "h-5 w-9" : "h-6 w-11",
              checked ? "bg-[var(--kido-bg-accent)]" : "bg-[var(--kido-border-strong)]"
            ),
          };
        }
        if (slot === "thumb") {
          return {
            className: cx(
              "inline-block rounded-full bg-white shadow-sm transition-transform",
              isCompact ? "h-3.5 w-3.5" : "h-4.5 w-4.5",
              checked
                ? isCompact
                  ? "translate-x-4.5"
                  : "translate-x-5.5"
                : "translate-x-0.5"
            ),
          };
        }
        return {
          className: cx("text-[var(--kido-text-primary)] font-medium", isCompact ? "text-xs" : "text-sm"),
        };
      }

      case "badge": {
        const variantCls =
          variant === "success"
            ? "bg-[var(--kido-bg-success)] text-[var(--kido-text-success)] border border-[var(--kido-text-success)]/25"
            : variant === "danger"
              ? "bg-[var(--kido-bg-danger)] text-[var(--kido-text-danger)] border border-[var(--kido-text-danger)]/25"
              : variant === "warning"
                ? "bg-[var(--kido-bg-warning)] text-[var(--kido-text-warning)] border border-[var(--kido-text-warning)]/25"
                : variant === "info"
                  ? "bg-[var(--kido-bg-info)] text-[var(--kido-text-info)] border border-[var(--kido-text-info)]/25"
                  : variant === "primary"
                    ? "bg-[var(--kido-bg-accent)] text-[var(--kido-text-on-accent)]"
                    : "bg-[var(--kido-bg-surface-subtle)] text-[var(--kido-text-secondary)] border border-[var(--kido-border-default)]";
        return {
          className: cx(
            "inline-flex items-center font-medium rounded-full whitespace-nowrap",
            isCompact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-0.5 text-xs",
            variantCls
          ),
        };
      }

      case "table": {
        if (slot === "root") {
          return {
            className: "w-full overflow-x-auto rounded-[var(--kido-radius-md)] border border-[var(--kido-border-default)]",
          };
        }
        if (slot === "table") {
          return { className: "w-full border-collapse text-left" };
        }
        if (slot === "thead") {
          return { className: "bg-[var(--kido-bg-surface-subtle)] border-b border-[var(--kido-border-default)]" };
        }
        if (slot === "th") {
          return {
            className: cx(
              "font-semibold uppercase tracking-wider text-[var(--kido-text-muted)]",
              isCompact ? "px-2.5 py-1.5 text-[11px]" : "px-4 py-2.5 text-xs"
            ),
          };
        }
        if (slot === "tbody") {
          return { className: "divide-y divide-[var(--kido-border-default)] bg-[var(--kido-bg-surface)]" };
        }
        if (slot === "tr") {
          return {
            className: "hover:bg-[var(--kido-bg-surface-subtle)] transition-colors cursor-pointer",
          };
        }
        if (slot === "trSelected") {
          return {
            className: "bg-[var(--kido-bg-info)] font-medium cursor-pointer",
          };
        }
        if (slot === "td") {
          return {
            className: cx(
              "text-[var(--kido-text-primary)] align-middle",
              isCompact ? "px-2.5 py-1.5 text-xs" : "px-4 py-3 text-sm"
            ),
          };
        }
        return {
          className: cx("text-center text-[var(--kido-text-muted)]", isCompact ? "py-4 text-xs" : "py-6 text-sm"),
        };
      }

      case "form-field": {
        if (slot === "root") {
          return { className: cx("flex flex-col", isCompact ? "gap-1" : "gap-1.5") };
        }
        if (slot === "label") {
          return {
            className: cx("font-medium text-[var(--kido-text-secondary)]", isCompact ? "text-xs" : "text-sm"),
          };
        }
        if (slot === "hint") {
          return {
            className: cx("text-[var(--kido-text-muted)]", isCompact ? "text-[11px]" : "text-xs"),
          };
        }
        return { className: "w-full" };
      }

      case "tabs": {
        if (slot === "root") {
          return { className: cx("flex flex-col", isCompact ? "gap-2.5" : "gap-4") };
        }
        if (slot === "list") {
          return {
            className:
              "inline-flex items-center gap-1 rounded-[var(--kido-radius-md)] bg-[var(--kido-bg-surface-subtle)] p-1 border border-[var(--kido-border-default)] w-fit",
          };
        }
        if (slot === "tab") {
          return {
            className: cx(
              "rounded-[var(--kido-radius-sm)] font-medium text-[var(--kido-text-muted)] hover:text-[var(--kido-text-primary)] transition-colors cursor-pointer",
              isCompact ? "px-2.5 py-1 text-xs" : "px-3.5 py-1.5 text-sm"
            ),
          };
        }
        if (slot === "tabActive") {
          return {
            className: cx(
              "rounded-[var(--kido-radius-sm)] font-semibold bg-[var(--kido-bg-surface)] text-[var(--kido-text-primary)] shadow-xs cursor-pointer",
              isCompact ? "px-2.5 py-1 text-xs" : "px-3.5 py-1.5 text-sm"
            ),
          };
        }
        return { className: "w-full" };
      }

      default:
        return { className: "" };
    }
  },
};
