/**
 * Pure planning for OS-scheduled due-task notifications (#143).
 */
import { dueDeadline, dueIsoToDate } from "./parse";
import type { TaskItem } from "./types";

export const MAX_SCHEDULED_TASK_NOTIFICATIONS = 24;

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
