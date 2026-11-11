/** Minimal row shape for keyboard navigation (matches `FlatTreeRow`). */
export type TreeKeyRow = { kind: "folder" | "note"; path: string; depth: number };

export type TreeKeyResult = {
  handled: boolean;
  /** New active row index. */
  active?: number;
  /** Folder to expand/collapse. */
  toggle?: string;
  /** Folder to select (as the target for new notes). */
  selectFolder?: string;
  /** Note to open. */
  open?: string;
  /** Note to move (asks for a folder). */
  move?: string;
  /** Clear multi-selection (#124). */
  clearSelection?: boolean;
  /** Select every visible note (#124). */
  selectAll?: boolean;
  /** Toggle this note in the multi-selection (Space, #124). */
  toggleSelect?: string;
  /**
   * Extend multi-selection to this row index (Shift+Arrow). Caller maps the
   * index to a note path via the flat row list (#124).
   */
  rangeTo?: number;
};

/**
 * WAI-ARIA tree keyboard behaviour for the note tree (#65). Arrow keys are
 * mirrored in right-to-left layouts. Multi-select chords (#124): Escape clears,
 * Shift+Arrow extends a range, Ctrl/Cmd+A selects all (via `modA`).
 */
export function treeKeyAction(
  rows: readonly TreeKeyRow[],
  activeIndex: number,
  key: string,
  expanded: ReadonlySet<string>,
  rtl = false,
  opts: { shift?: boolean; modA?: boolean } = {},
): TreeKeyResult {
  const last = rows.length - 1;
  const i = Math.max(0, Math.min(activeIndex, last));
  const row = rows[i];
  if (!row) return { handled: false };

  if (opts.modA) {
    return { handled: true, selectAll: true };
  }
  if (key === "Escape") {
    return { handled: true, clearSelection: true };
  }

  const k = rtl && key === "ArrowLeft" ? "ArrowRight" : rtl && key === "ArrowRight" ? "ArrowLeft" : key;
  const isOpenFolder = row.kind === "folder" && expanded.has(row.path);

  switch (k) {
    case "ArrowDown": {
      const active = Math.min(i + 1, last);
      return opts.shift
        ? { handled: true, active, rangeTo: active }
        : { handled: true, active };
    }
    case "ArrowUp": {
      const active = Math.max(i - 1, 0);
      return opts.shift
        ? { handled: true, active, rangeTo: active }
        : { handled: true, active };
    }
    case "Home":
      return opts.shift
        ? { handled: true, active: 0, rangeTo: 0 }
        : { handled: true, active: 0 };
    case "End":
      return opts.shift
        ? { handled: true, active: last, rangeTo: last }
        : { handled: true, active: last };
    case "ArrowRight":
      if (row.kind !== "folder") return { handled: true };
      return isOpenFolder ? { handled: true, active: Math.min(i + 1, last) } : { handled: true, toggle: row.path };
    case "ArrowLeft": {
      if (isOpenFolder) return { handled: true, toggle: row.path };
      for (let j = i - 1; j >= 0; j -= 1) {
        if (rows[j].depth < row.depth) return { handled: true, active: j };
      }
      return { handled: true };
    }
    case "Enter":
      return row.kind === "folder"
        ? { handled: true, toggle: row.path, selectFolder: row.path }
        : { handled: true, open: row.path };
    case " ":
      // Space: toggle multi-select on the focused note (#124); folders still expand.
      return row.kind === "folder"
        ? { handled: true, toggle: row.path, selectFolder: row.path }
        : { handled: true, toggleSelect: row.path };
    case "m":
    case "M":
      return row.kind === "note" ? { handled: true, move: row.path } : { handled: false };
    default:
      return { handled: false };
  }
}
