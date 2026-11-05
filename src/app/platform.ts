import { invoke } from "@tauri-apps/api/core";

export async function applyPlatformDataset(): Promise<string> {
  const os = await invoke<string>("get_platform");
  document.documentElement.dataset.os = os;
  return os;
}
