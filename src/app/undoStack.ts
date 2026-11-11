/**
 * Session-only undo stack for reversible app actions (#122).
 * Cleared on vault switch; not for editor CodeMirror history.
 */

export type UndoEntry = {
  id: string;
  /** Short label for the toast / cheatsheet (already translated). */
  label: string;
  undo: () => Promise<void>;
};

export type UndoStack = {
  push: (entry: Omit<UndoEntry, "id"> & { id?: string }) => UndoEntry;
  pop: () => UndoEntry | null;
  peek: () => UndoEntry | null;
  remove: (id: string) => void;
  clear: () => void;
  size: () => number;
  entries: () => readonly UndoEntry[];
};

let seq = 0;

export function createUndoStack(max = 20): UndoStack {
  const items: UndoEntry[] = [];

  return {
    push(entry) {
      const full: UndoEntry = {
        id: entry.id ?? `undo-${++seq}`,
        label: entry.label,
        undo: entry.undo,
      };
      items.push(full);
      while (items.length > max) items.shift();
      return full;
    },
    pop() {
      return items.pop() ?? null;
    },
    peek() {
      return items.length ? items[items.length - 1]! : null;
    },
    remove(id) {
      const i = items.findIndex((e) => e.id === id);
      if (i >= 0) items.splice(i, 1);
    },
    clear() {
      items.length = 0;
    },
    size() {
      return items.length;
    },
    entries() {
      return items;
    },
  };
}
