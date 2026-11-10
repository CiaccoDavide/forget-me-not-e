/* eslint-disable @typescript-eslint/no-explicit-any */
import { createContext, useContext, type ReactNode } from "react";

/** Closure bag for Settings tab panels (#81). Shell owns real types. */
export type SettingsCtx = Record<string, any>;

const Ctx = createContext<SettingsCtx | null>(null);

export function SettingsCtxProvider({
  value,
  children,
}: {
  value: SettingsCtx;
  children: ReactNode;
}) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSettingsCtx(): SettingsCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSettingsCtx outside provider");
  return v;
}
