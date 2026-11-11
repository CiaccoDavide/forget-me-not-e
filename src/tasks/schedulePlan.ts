/**
 * Pure planning for OS-scheduled notifications (#143).
 */
import type { EventItem } from "../events/types";
import { dueDeadline, dueIsoToDate } from "./parse";
import type { TaskItem } from "./types";

export const MAX_SCHEDULED_TASK_NOTIFICATIONS = 24;
export const MAX_SCHEDULED_EVENT_NOTIFICATIONS = 24;
export const MAX_SCHEDULED_ALARM_NOTIFICATIONS = 16;

export type PlannedTaskNotification = {
  key: string;
  /** When the OS should fire (must be in the future for Schedule.at). */
  fireAt: Date;
  titleKey: "notifications.overdueTask" | "notifications.taskDueSoon";
  label: string;
  dueIso: string;
  notePath: string | null;
  lineIndex: number;
};

export type PlannedEventNotification = {
  key: string;
  fireAt: Date;
  titleKey: "notifications.eventStarting";
  label: string;
  startIso: string;
  notePath: string | null;
  lineIndex: number;
};

export type PlannedAlarmNotification = {
  key: string;
  fireAt: Date;
  titleKey: "notifications.alarm";
  label: string;
  at: string;
  alarmId: string;
};

/** Stable positive 31-bit id for the notification plugin. */
export function notificationIdFor(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const id = (h >>> 0) % 0x7fffffff;
  return id === 0 ? 1 : id;
}

function taskKey(task: TaskItem): string {
  return `task|${task.notePath ?? ""}|${task.lineIndex}|${task.dueIso ?? ""}`;
}

/**
 * Pick up to `limit` incomplete @due tasks to schedule, soonest first.
 * Overdue items get `now + overdueDelayMs` so Schedule.at stays in the future.
 */
export function planDueTaskNotifications(
  tasks: TaskItem[],
  now = new Date(),
  opts?: { limit?: number; overdueDelayMs?: number; horizonMs?: number },
): PlannedTaskNotification[] {
  const limit = opts?.limit ?? MAX_SCHEDULED_TASK_NOTIFICATIONS;
  const overdueDelayMs = opts?.overdueDelayMs ?? 5_000;
  const horizonMs = opts?.horizonMs ?? 14 * 24 * 60 * 60 * 1000;
  const horizonEnd = now.getTime() + horizonMs;

  const planned: PlannedTaskNotification[] = [];
  for (const task of tasks) {
    if (task.checked) continue;
    if (task.waitingFor && !task.dueIso) continue;
    if (!task.dueIso) continue;
    const due = task.due ?? dueIsoToDate(task.dueIso);
    if (!due) continue;
    const deadline = dueDeadline(due, task.dueIso);
    const t = deadline.getTime();
    if (t > horizonEnd) continue;

    const overdue = t <= now.getTime();
    const fireAt = overdue
      ? new Date(now.getTime() + overdueDelayMs)
      : deadline;

    planned.push({
      key: taskKey(task),
      fireAt,
      titleKey: overdue
        ? "notifications.overdueTask"
        : "notifications.taskDueSoon",
      label: task.label || "",
      dueIso: task.dueIso,
      notePath: task.notePath ?? null,
      lineIndex: task.lineIndex,
    });
  }

  planned.sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime());
  return planned.slice(0, limit);
}

function eventKey(event: EventItem): string {
  return `event|${event.notePath ?? ""}|${event.lineIndex}|${event.startIso}`;
}

/**
 * Schedule @event starts (soonest first). Overdue → short delay so Schedule.at
 * stays valid.
 */
export function planEventNotifications(
  events: EventItem[],
  now = new Date(),
  opts?: { limit?: number; overdueDelayMs?: number; horizonMs?: number },
): PlannedEventNotification[] {
  const limit = opts?.limit ?? MAX_SCHEDULED_EVENT_NOTIFICATIONS;
  const overdueDelayMs = opts?.overdueDelayMs ?? 5_000;
  const horizonMs = opts?.horizonMs ?? 14 * 24 * 60 * 60 * 1000;
  const horizonEnd = now.getTime() + horizonMs;

  const planned: PlannedEventNotification[] = [];
  for (const event of events) {
    const start = dueIsoToDate(event.startIso);
    if (!start) continue;
    const t = start.getTime();
    if (t > horizonEnd) continue;
    const overdue = t <= now.getTime();
    const fireAt = overdue
      ? new Date(now.getTime() + overdueDelayMs)
      : start;
    planned.push({
      key: eventKey(event),
      fireAt,
      titleKey: "notifications.eventStarting",
      label: event.title || "",
      startIso: event.startIso,
      notePath: event.notePath ?? null,
      lineIndex: event.lineIndex,
    });
  }
  planned.sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime());
  return planned.slice(0, limit);
}

export type AlarmLike = { id: string; at: string; label: string; fired: boolean };

/**
 * Unfired alarms within the horizon.
 */
export function planAlarmNotifications(
  alarms: AlarmLike[],
  now = new Date(),
  opts?: { limit?: number; overdueDelayMs?: number; horizonMs?: number },
): PlannedAlarmNotification[] {
  const limit = opts?.limit ?? MAX_SCHEDULED_ALARM_NOTIFICATIONS;
  const overdueDelayMs = opts?.overdueDelayMs ?? 5_000;
  const horizonMs = opts?.horizonMs ?? 14 * 24 * 60 * 60 * 1000;
  const horizonEnd = now.getTime() + horizonMs;

  const planned: PlannedAlarmNotification[] = [];
  for (const alarm of alarms) {
    if (alarm.fired) continue;
    const at = dueIsoToDate(alarm.at.replace("T", " "));
    if (!at) continue;
    const t = at.getTime();
    if (t > horizonEnd) continue;
    const overdue = t <= now.getTime();
    planned.push({
      key: `alarm|${alarm.id}|${alarm.at}`,
      fireAt: overdue ? new Date(now.getTime() + overdueDelayMs) : at,
      titleKey: "notifications.alarm",
      label: alarm.label || "",
      at: alarm.at,
      alarmId: alarm.id,
    });
  }
  planned.sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime());
  return planned.slice(0, limit);
}
