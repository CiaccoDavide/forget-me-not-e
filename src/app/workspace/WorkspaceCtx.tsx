/* eslint-disable @typescript-eslint/no-explicit-any */
import { createContext, useContext, type ReactNode } from "react";

/** Closure bag for Workspace mainMode panels (#80). Shell owns real types. */
export type WorkspaceCtx = Record<string, any>;

const Ctx = createContext<WorkspaceCtx | null>(null);

export function WorkspaceCtxProvider({
  value,
  children,
}: {
  value: WorkspaceCtx;
  children: ReactNode;
}) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWorkspaceCtx(): WorkspaceCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWorkspaceCtx outside provider");
  return v;
}
