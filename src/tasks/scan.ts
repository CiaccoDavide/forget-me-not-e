import { localVault } from "../vault/api";
import { parseTasks } from "./parse";
import type { TaskItem } from "./types";

export async function scanVaultTasks(): Promise<TaskItem[]> {
  const notes = await localVault.listNotes();
  const all: TaskItem[] = [];

  for (const note of notes) {
    try {
      const markdown = await localVault.readNote(note.path);
      all.push(...parseTasks(markdown, note.path));
    } catch {
      // skip unreadable notes
    }
  }

  return all;
}

export function upcomingIncomplete(tasks: TaskItem[]): TaskItem[] {
  return tasks
    .filter((t) => !t.checked && t.due && t.dueIso)
    .sort((a, b) => {
      const at = a.due!.getTime();
      const bt = b.due!.getTime();
      if (at !== bt) return at - bt;
      return (a.notePath ?? "").localeCompare(b.notePath ?? "");
    });
}
