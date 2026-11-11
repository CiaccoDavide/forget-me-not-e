import type { CSSProperties, ReactNode } from "react";
import "./layout.css";

import type { SpaceScale } from "./Stack";

type Props = {
  children: ReactNode;
  gap?: SpaceScale;
  wrap?: boolean;
  className?: string;
  /** Only for runtime-computed values (#128). */
  style?: CSSProperties;
};

/** Horizontal flex row; `gap` uses `--space-N` tokens. */
export function Row({ children, gap = 2, wrap = false, className, style }: Props) {
  return (
    <div
      className={`tmn-row${className ? ` ${className}` : ""}`}
      data-gap={gap}
      data-wrap={wrap ? "true" : undefined}
      style={style}
    >
      {children}
    </div>
  );
}
