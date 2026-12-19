import type { CSSProperties, ReactElement } from "react";
import type { KidoRendererEngine } from "../../core/index.js";
import { useKidoEngine } from "./useKidoEngine.js";
import { KidoNode, type KidoReactComponentOverride } from "./KidoNode.js";

export interface KidoRendererProps {
  engine: KidoRendererEngine;
  /** Optional custom component overrides keyed by component type. */
  components?: Record<string, KidoReactComponentOverride>;
  className?: string;
}

/**
 * React 18/19 renderer component for KidoRendererEngine.
 */
export function KidoRenderer({
  engine,
  components,
  className,
}: KidoRendererProps): ReactElement {
  const { snapshot, context } = useKidoEngine(engine);

  const rootStyle: CSSProperties = {
    width: "100%",
    height: "100%",
    ...(snapshot.tokens.cssVars as unknown as CSSProperties),
  };

  const rootClassName = className
    ? `kido-renderer-root @container ${className}`
    : "kido-renderer-root @container";

  return (
    <div
      className={rootClassName}
      data-kido-schema={snapshot.schemaId}
      data-kido-theme={snapshot.theme.id}
      data-kido-style-adapter={snapshot.styleAdapterId}
      data-kido-density={snapshot.density}
      style={rootStyle}
    >
      {snapshot.tree.map((rootNode) => (
        <KidoNode
          key={rootNode.id}
          node={rootNode}
          context={context}
          components={components}
        />
      ))}
    </div>
  );
}
