import { invoke } from "@tauri-apps/api/core";

export type AppConfig = {
  clientId: string | null;
  runInBackground: boolean;
};

export async function getAppConfig(): Promise<AppConfig> {
  return invoke<AppConfig>("get_app_config");
}

export async function setRunInBackground(enabled: boolean): Promise<void> {
  await invoke("set_run_in_background", { enabled });
}
