import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import { dueUrgency } from "./parse";
import { scanVaultTasks, upcomingIncomplete } from "./scan";
import type { TaskItem } from "./types";

const notified = new Set<string>();

function notifyKey(task: TaskItem): string {
  return `${task.notePath ?? ""}|${task.lineIndex}|${task.dueIso ?? ""}`;
}

export async function ensureNotificationPermission(): Promise<boolean> {
  let granted = await isPermissionGranted();
  if (!granted) {
    const permission = await requestPermission();
    granted = permission === "granted";
  }
  return granted;
}

export async function checkAndNotifyTasks(): Promise<void> {
  const granted = await ensureNotificationPermission();
  if (!granted) return;

  const upcoming = upcomingIncomplete(await scanVaultTasks());
  for (const task of upcoming) {
    const urgency = dueUrgency(task.due);
    if (urgency !== "overdue" && urgency !== "soon") continue;

    const key = notifyKey(task);
    if (notified.has(key)) continue;
    notified.add(key);

    const title =
      urgency === "overdue" ? "Overdue task" : "Task due soon";
    const body = `${task.label || "Untitled task"} · ${task.dueIso}${
      task.notePath ? ` (${task.notePath})` : ""
    }`;

    sendNotification({ title, body });
  }
}

export function startTaskNotificationLoop(
  intervalMs = 3 * 60 * 1000,
): () => void {
  let cancelled = false;
  const tick = () => {
    if (cancelled) return;
    void checkAndNotifyTasks();
  };
  tick();
  const id = window.setInterval(tick, intervalMs);
  return () => {
    cancelled = true;
    window.clearInterval(id);
  };
}

export function resetNotificationDedupe(): void {
  notified.clear();
}
