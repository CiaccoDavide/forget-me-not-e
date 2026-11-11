import type { CSSProperties, ReactNode } from "react";
import "./layout.css";

export type SpaceScale = 1 | 2 | 3 | 4 | 5 | 6;

type Props = {
  children: ReactNode;
  gap?: SpaceScale;
  className?: string;
  /** Only for runtime-computed values (#128). */
  style?: CSSProperties;
};

/** Vertical flex stack; `gap` uses `--space-N` tokens. */
export function Stack({ children, gap = 3, className, style }: Props) {
  return (
    <div
      className={`tmn-stack${className ? ` ${className}` : ""}`}
      data-gap={gap}
      style={style}
    >
      {children}
    </div>
  );
}
