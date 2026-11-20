import {
  isPermissionGranted,
  onAction,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import { dueAlarms, markAlarmFired } from "../alarms/api";
import { t } from "../i18n";
import { dueUrgency } from "./parse";
import { scanVaultTasks, upcomingIncomplete } from "./scan";
import type { TaskItem } from "./types";
import { createNotificationPermission } from "./notificationPermission";

/** Per-device flag: the in-context prompt was shown once (#202). */
const ASKED_KEY = "fmn.notificationPermissionAsked";
let askedThisSession = false;

/** Ask once, in context; background work only checks (#202). */
export const notificationPermission = createNotificationPermission({
  isGranted: isPermissionGranted,
  request: requestPermission,
  wasAsked: () => {
    if (askedThisSession) return true;
    try {
      return localStorage.getItem(ASKED_KEY) === "1";
    } catch {
      return false;
    }
  },
  markAsked: () => {
    askedThisSession = true;
    try {
      localStorage.setItem(ASKED_KEY, "1");
    } catch {
      /* storage unavailable: the session flag still holds */
    }
  },
});

const notified = new Set<string>();
const alarmNotified = new Set<string>();

let quietHoursStart: string | null = null;
let quietHoursEnd: string | null = null;

export type NotificationOpenTarget = {
  notePath: string;
  lineIndex: number | null;
};

function notifyKey(task: TaskItem): string {
  return `${task.notePath ?? ""}|${task.lineIndex}|${task.dueIso ?? ""}`;
}

export function setQuietHours(
  start: string | null | undefined,
  end: string | null | undefined,
): void {
  quietHoursStart = start?.trim() || null;
  quietHoursEnd = end?.trim() || null;
}

/** Parse `HH:MM` to minutes since midnight; null if invalid. */
function parseHm(value: string): number | null {
  const m = value.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

export function isQuietHours(
  now = new Date(),
  start = quietHoursStart,
  end = quietHoursEnd,
): boolean {
  if (!start || !end) return false;
  const s = parseHm(start);
  const e = parseHm(end);
  if (s == null || e == null) return false;
  const cur = now.getHours() * 60 + now.getMinutes();
  if (s === e) return true;
  if (s < e) return cur >= s && cur < e;
  // wraps midnight
  return cur >= s || cur < e;
}

/**
 * In-context request (setting a reminder, an alarm, starting Focus):
 * shows the system dialog at most once per device. Pass `explicit` for
 * the Settings button, where the user asked for it.
 */
export function ensureNotificationPermission(
  opts: { explicit?: boolean } = {},
): Promise<boolean> {
  return notificationPermission.request(opts);
}

export async function checkAndNotifyAlarms(): Promise<void> {
  if (isQuietHours()) return;

  // Background check: never prompts (#202).
  const granted = await notificationPermission.has();
  if (!granted) return;

  let due;
  try {
    due = await dueAlarms();
  } catch {
    return;
  }
  for (const alarm of due) {
    if (alarmNotified.has(alarm.id)) continue;
    alarmNotified.add(alarm.id);
    sendNotification({
      title: t("notifications.alarm"),
      body: `${alarm.label} · ${alarm.at}`,
    });
    try {
      await markAlarmFired(alarm.id);
    } catch {
      /* keep trying next tick */
    }
  }
}

export async function checkAndNotifyTasks(): Promise<void> {
  // Mobile: keep OS schedules fresh whenever we would have polled (#143).
  try {
    const { usesOsScheduledNotifications, rescheduleDueTaskNotifications } =
      await import("./scheduleNotifications");
    if (usesOsScheduledNotifications()) {
      await rescheduleDueTaskNotifications();
      await checkAndNotifyAlarms();
      return;
    }
  } catch {
    /* fall through to desktop poll */
  }

  if (isQuietHours()) return;

  // Background poll: never prompts (#202).
  const granted = await notificationPermission.has();
  if (!granted) return;

  await checkAndNotifyAlarms();

  const upcoming = upcomingIncomplete(await scanVaultTasks());
  for (const task of upcoming) {
    // Waiting/defer alone never notify; only real @due drives alerts.
    if (task.waitingFor && !task.dueIso) continue;
    if (!task.dueIso) continue;
    const urgency = dueUrgency(task.due, undefined, task.dueIso);
    if (urgency !== "overdue" && urgency !== "soon") continue;

    const key = notifyKey(task);
    if (notified.has(key)) continue;
    notified.add(key);

    const title =
      urgency === "overdue"
        ? t("notifications.overdueTask")
        : t("notifications.taskDueSoon");
    const body = `${task.label || t("notifications.untitledTask")} · ${task.dueIso}${
      task.notePath ? ` (${task.notePath})` : ""
    }`;

    sendNotification({
      title,
      body,
      extra: task.notePath
        ? {
            notePath: task.notePath,
            lineIndex: String(task.lineIndex),
          }
        : undefined,
    });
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

/** Listen for notification clicks that carry a note target. */
export async function startNotificationOpenListener(
  onOpen: (target: NotificationOpenTarget) => void,
): Promise<() => void> {
  const listener = await onAction((event) => {
    const notification = event.notification;
    if (!notification) return;
    const extra = notification.extra ?? {};
    const notePath = extra.notePath;
    if (typeof notePath !== "string" || !notePath.trim()) return;
    const rawLine = extra.lineIndex;
    const lineIndex =
      typeof rawLine === "string" || typeof rawLine === "number"
        ? Number(rawLine)
        : NaN;
    onOpen({
      notePath,
      lineIndex: Number.isFinite(lineIndex) ? lineIndex : null,
    });
  });
  return () => {
    void listener.unregister();
  };
}

export function resetNotificationDedupe(): void {
  notified.clear();
  alarmNotified.clear();
}
