import type { IndexedNote } from "../meta/types";
import { openTasks } from "./filters";
import { dueUrgency } from "./parse";
import type { TaskItem } from "./types";

export type ProjectRollup = {
  open: number;
  overdue: number;
  nextDue: Date | null;
  nextDueIso: string | null;
};

function emptyRollup(): ProjectRollup {
  return { open: 0, overdue: 0, nextDue: null, nextDueIso: null };
}

function bumpRollup(target: ProjectRollup, task: TaskItem): void {
  target.open += 1;
  if (dueUrgency(task.due, undefined, task.dueIso) === "overdue") {
    target.overdue += 1;
  }
  if (task.due) {
    const t = task.due.getTime();
    if (target.nextDue == null || t < target.nextDue.getTime()) {
      target.nextDue = task.due;
      target.nextDueIso = task.dueIso;
    }
  }
}

/** Parent folder prefixes for a note path (`a/b/c.md` → `a/b`, `a`). */
export function folderPrefixes(notePath: string): string[] {
  const norm = notePath.replace(/\\/g, "/");
  const slash = norm.lastIndexOf("/");
  if (slash <= 0) return [];
  const folders: string[] = [];
  let rest = norm.slice(0, slash);
  while (rest) {
    folders.push(rest);
    const i = rest.lastIndexOf("/");
    if (i <= 0) break;
    rest = rest.slice(0, i);
  }
  return folders;
}

export function noteUnderFolder(
  notePath: string | undefined,
  folderPath: string,
): boolean {
  if (!notePath) return false;
  const n = notePath.replace(/\\/g, "/");
  const f = folderPath.replace(/\\/g, "/");
  return n === f || n.startsWith(`${f}/`);
}

export function buildFolderRollups(
  tasks: TaskItem[],
): Map<string, ProjectRollup> {
  const map = new Map<string, ProjectRollup>();
  for (const task of openTasks(tasks)) {
    if (!task.notePath) continue;
    for (const folder of folderPrefixes(task.notePath)) {
      let entry = map.get(folder);
      if (!entry) {
        entry = emptyRollup();
        map.set(folder, entry);
      }
      bumpRollup(entry, task);
    }
  }
  return map;
}

export function buildTagRollups(
  tasks: TaskItem[],
  byPath: Map<string, IndexedNote>,
): Map<string, ProjectRollup> {
  const map = new Map<string, ProjectRollup>();
  for (const task of openTasks(tasks)) {
    if (!task.notePath) continue;
    const note = byPath.get(task.notePath);
    if (!note?.tagKeys.length) continue;
    for (const key of note.tagKeys) {
      let entry = map.get(key);
      if (!entry) {
        entry = emptyRollup();
        map.set(key, entry);
      }
      bumpRollup(entry, task);
    }
  }
  return map;
}
