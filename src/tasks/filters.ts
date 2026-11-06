import { dueUrgency } from "./parse";
import type { TaskItem } from "./types";

export type TaskDueFilter =
  | "all"
  | "overdue"
  | "soon"
  | "dated"
  | "undated"
  | "waiting"
  | "deferred";

export function openTasks(tasks: TaskItem[]): TaskItem[] {
  return tasks.filter((t) => !t.checked);
}

export function filterOpenTasks(
  tasks: TaskItem[],
  opts: { due?: TaskDueFilter; q?: string } = {},
): TaskItem[] {
  const due = opts.due ?? "all";
  const q = opts.q?.trim().toLowerCase() ?? "";
  return openTasks(tasks)
    .filter((t) => {
      if (due === "dated" && !t.dueIso) return false;
      if (due === "undated" && t.dueIso) return false;
      if (due === "waiting" && !t.waitingFor) return false;
      if (due === "deferred" && !t.deferIso) return false;
      if (due === "overdue") {
        return dueUrgency(t.due, undefined, t.dueIso) === "overdue";
      }
      if (due === "soon") {
        return dueUrgency(t.due, undefined, t.dueIso) === "soon";
      }
      if (q) {
        const hay =
          `${t.label} ${t.notePath ?? ""} ${t.dueIso ?? ""} ${t.waitingFor ?? ""} ${t.deferIso ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const ad =
        a.due?.getTime() ??
        a.defer?.getTime() ??
        Number.POSITIVE_INFINITY;
      const bd =
        b.due?.getTime() ??
        b.defer?.getTime() ??
        Number.POSITIVE_INFINITY;
      if (ad !== bd) return ad - bd;
      return (a.notePath ?? "").localeCompare(b.notePath ?? "");
    });
}
