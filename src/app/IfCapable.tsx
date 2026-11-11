import type { ReactNode } from "react";
import { type CapabilityKey, useCapability } from "./platform";

/** Render children only when the named capability is on (#137). */
export function IfCapable({
  name,
  children,
  fallback = null,
}: {
  name: CapabilityKey;
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const on = useCapability(name);
  return on ? children : fallback;
}
