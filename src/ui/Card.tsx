import type { CSSProperties, ReactNode } from "react";
import "./layout.css";

type Props = {
  children: ReactNode;
  className?: string;
  id?: string;
  /** Only for runtime-computed values (#128). */
  style?: CSSProperties;
};

/** Bordered inset panel (same look as `.sync-card`). */
export function Card({ children, className, id, style }: Props) {
  return (
    <div
      id={id}
      className={`tmn-card${className ? ` ${className}` : ""}`}
      style={style}
    >
      {children}
    </div>
  );
}
