import type { TreeKeyRow } from "./treeKeys";

/** Multi-select state for the note tree (#124). Anchor is the range start. */
export type TreeSelection = {
  paths: ReadonlySet<string>;
  anchor: string | null;
};

export const EMPTY_TREE_SELECTION: TreeSelection = {
  paths: new Set(),
  anchor: null,
};

/** Visible note paths in flat tree order (folders skipped). */
export function visibleNotePaths(rows: readonly TreeKeyRow[]): string[] {
  const out: string[] = [];
  for (const row of rows) {
    if (row.kind === "note") out.push(row.path);
  }
  return out;
}

/** Inclusive range of note paths between two rows in the visible list. */
export function notePathsInRange(
  rows: readonly TreeKeyRow[],
  fromPath: string,
  toPath: string,
): string[] {
  let a = -1;
  let b = -1;
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (row.path === fromPath) a = i;
    if (row.path === toPath) b = i;
  }
  if (a < 0 || b < 0) {
    const only = a >= 0 ? fromPath : b >= 0 ? toPath : null;
    return only && rows[a >= 0 ? a : b]?.kind === "note" ? [only] : [];
  }
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const out: string[] = [];
  for (let i = lo; i <= hi; i += 1) {
    const row = rows[i];
    if (row.kind === "note") out.push(row.path);
  }
  return out;
}

/** ⌘/Ctrl-click: toggle one note; folders are ignored. */
export function toggleNotePath(
  sel: TreeSelection,
  path: string,
): TreeSelection {
  const next = new Set(sel.paths);
  if (next.has(path)) next.delete(path);
  else next.add(path);
  return { paths: next, anchor: path };
}

/** Shift-click / Shift+arrow: select notes in the visible range from anchor. */
export function selectNoteRange(
  rows: readonly TreeKeyRow[],
  sel: TreeSelection,
  toPath: string,
): TreeSelection {
  const anchor = sel.anchor ?? toPath;
  const range = notePathsInRange(rows, anchor, toPath);
  return { paths: new Set(range), anchor };
}

/** Plain click: single selection (or empty if not a note). */
export function selectOnlyNote(path: string | null): TreeSelection {
  if (!path) return EMPTY_TREE_SELECTION;
  return { paths: new Set([path]), anchor: path };
}

/**
 * Selection after opening a note with a plain click/tap. On touch phones a
 * tap only opens; selecting is a long-press (#191), otherwise the bulk
 * "1 selected" bar appears on every tap.
 */
export function selectionAfterOpen(
  path: string,
  opts: { touch: boolean },
): TreeSelection {
  return opts.touch ? EMPTY_TREE_SELECTION : selectOnlyNote(path);
}

/** ⌘/Ctrl-A: all currently visible notes. */
export function selectAllVisibleNotes(
  rows: readonly TreeKeyRow[],
): TreeSelection {
  const notes = visibleNotePaths(rows);
  return {
    paths: new Set(notes),
    anchor: notes[0] ?? null,
  };
}

export function clearTreeSelection(): TreeSelection {
  return EMPTY_TREE_SELECTION;
}

/** Drop payload: one or many note paths (legacy single-path MIME still works). */
export function encodeNoteDragPaths(paths: readonly string[]): string {
  return JSON.stringify(paths);
}

export function decodeNoteDragPaths(
  multiJson: string,
  legacySingle: string,
): string[] {
  if (multiJson) {
    try {
      const parsed = JSON.parse(multiJson) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.filter((p): p is string => typeof p === "string" && p.length > 0);
      }
    } catch {
      /* fall through */
    }
  }
  return legacySingle ? [legacySingle] : [];
}
