import { invoke } from "@tauri-apps/api/core";
import type { AppTheme } from "../vault/types";
import { normalizeTheme } from "../vault/types";

export type AppConfig = {
  clientId: string | null;
  runInBackground: boolean;
  launchAgentReminders: boolean;
  notificationPollMinutes: number;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  recentVaults: string[];
  theme: AppTheme;
};

export async function getAppConfig(): Promise<AppConfig> {
  const raw = await invoke<AppConfig & { theme?: string }>("get_app_config");
  return { ...raw, theme: normalizeTheme(raw.theme) };
}

export async function setTheme(theme: AppTheme): Promise<void> {
  await invoke("set_theme", { theme });
}

export function applyTheme(theme: AppTheme) {
  document.documentElement.dataset.theme = theme;
}

export async function setRunInBackground(enabled: boolean): Promise<void> {
  await invoke("set_run_in_background", { enabled });
}

export async function setLaunchAgentReminders(enabled: boolean): Promise<void> {
  await invoke("set_launch_agent_reminders", { enabled });
}

export async function setNotificationPrefs(opts: {
  pollMinutes: number;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
}): Promise<void> {
  await invoke("set_notification_prefs", {
    pollMinutes: opts.pollMinutes,
    quietHoursStart: opts.quietHoursStart,
    quietHoursEnd: opts.quietHoursEnd,
  });
}
