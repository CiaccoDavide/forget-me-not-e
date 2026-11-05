import { revealItemInDir } from "@tauri-apps/plugin-opener";

export function revealLabel(): string {
  return document.documentElement.dataset.os === "macos"
    ? "Show in Finder"
    : "Show in folder";
}

export function absVaultPath(vaultPath: string, relative: string): string {
  const root = vaultPath.replace(/[/\\]+$/, "");
  const rel = relative.replace(/^[/\\]+/, "").replace(/\\/g, "/");
  const sep = vaultPath.includes("\\") && !vaultPath.includes("/") ? "\\" : "/";
  return `${root}${sep}${rel.replace(/\//g, sep)}`;
}

export async function revealPath(absPath: string): Promise<void> {
  await revealItemInDir(absPath);
}
