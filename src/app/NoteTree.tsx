import { t } from "../i18n";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  House,
  X,
} from "lucide-react";
import {
  memo,
  type DragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ContextMenu, type ContextMenuState } from "../ui/ContextMenu";
import type { ToolbarMenuItem } from "../ui/ToolbarMenu";
import { useLongPress } from "../ui/useLongPress";
import { useFormFactor } from "./platform";
import { treeKeyAction } from "./treeKeys";
import {
  clearTreeSelection,
  decodeNoteDragPaths,
  encodeNoteDragPaths,
  selectAllVisibleNotes,
  selectNoteRange,
  selectOnlyNote,
  selectionAfterOpen,
  toggleNotePath,
  type TreeSelection,
  EMPTY_TREE_SELECTION,
} from "./treeSelection";
import type { ProjectRollup } from "../tasks/rollup";
import {
  flattenVisibleTree,
  type FlatTreeRow,
  type TreeNode,
} from "../vault/tree";

export type NoteTreeNoteAction =
  | "open"
  | "rename"
  | "duplicate"
  | "reveal"
  | "delete";

export type NoteTreeBulkAction =
  | "move"
  | "tag"
  | "untag"
  | "category"
  | "pin"
  | "unpin"
  | "trash"
  | "export";

type Props = {
  nodes: TreeNode[];
  activePath: string | null;
  selectedFolderPath: string | null;
  expanded: Set<string>;
  onToggleExpand: (folderPath: string) => void;
  onSelectFolder: (folderPath: string | null) => void;
  onOpenNote: (path: string) => void;
  /** @deprecated Prefer onMoveNotes; kept for single-note drops. */
  onMoveNote: (from: string, folderPath: string | null) => void;
  /** Move one or many notes onto a folder (#124). */
  onMoveNotes?: (from: string[], folderPath: string | null) => void;
  noteMeta?: (
    path: string,
  ) => { category?: string | null; tags?: string[] } | undefined;
  folderRollup?: (path: string) => ProjectRollup | undefined;
  folderRollupTitle?: (rollup: ProjectRollup) => string;
  onOpenFolderRollup?: (path: string) => void;
  /** Keyboard "move note" (M): ask where to move it (#65). */
  onRequestMove?: (path: string) => void;
  /** Sidebar note context menu actions (#94). */
  onNoteAction?: (path: string, action: NoteTreeNoteAction) => void;
  /** Bulk actions for a multi-selection (#124). */
  onBulkAction?: (paths: string[], action: NoteTreeBulkAction) => void;
  /** Platform-specific “Show in Finder/Explorer” label. */
  revealLabel?: string;
};

/** Stable DOM id for a row (target of aria-activedescendant). */
function rowId(row: FlatTreeRow): string {
  return `tree-${row.kind}-${encodeURIComponent(row.path)}`;
}

const NOTE_DRAG = "application/x-forgetmenote-path";
const NOTE_DRAG_MULTI = "application/x-forgetmenote-paths";
const EDGE_PX = 36;
const SCROLL_STEP = 18;

function rowPad(depth: number): string {
  return `${0.45 + depth * 0.75}rem`;
}

function NoteTreeImpl({
  nodes,
  activePath,
  selectedFolderPath,
  expanded,
  onToggleExpand,
  onSelectFolder,
  onOpenNote,
  onMoveNote,
  onMoveNotes,
  noteMeta,
  folderRollup,
  folderRollupTitle,
  onOpenFolderRollup,
  onRequestMove,
  onNoteAction,
  onBulkAction,
  revealLabel,
}: Props) {
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [noteMenu, setNoteMenu] = useState<ContextMenuState | null>(null);
  const [selection, setSelection] = useState<TreeSelection>(EMPTY_TREE_SELECTION);
  const parentRef = useRef<HTMLDivElement | null>(null);
  const dragScrollRaf = useRef<number | null>(null);
  const dragScrollDir = useRef(0);
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const formFactor = useFormFactor();
  const allowHtml5Drag = formFactor === "desktop";
  const longPressPathRef = useRef<string | null>(null);
  const suppressClickRef = useRef(false);

  const rows = useMemo(
    () => flattenVisibleTree(nodes, expanded),
    [nodes, expanded],
  );
  // Keyboard cursor (#65): one Tab stop for the whole tree, arrows move it.
  const [activeIndex, setActiveIndex] = useState(0);
  useEffect(() => {
    const i = rows.findIndex((r) => r.kind === "note" && r.path === activePath);
    if (i >= 0) setActiveIndex(i);
  }, [rows, activePath]);
  // Drop selection entries that disappeared from the vault.
  useEffect(() => {
    const visible = new Set(
      rows.filter((r) => r.kind === "note").map((r) => r.path),
    );
    setSelection((prev) => {
      if (prev.paths.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      for (const p of prev.paths) {
        if (visible.has(p)) next.add(p);
        else changed = true;
      }
      if (!changed) return prev;
      return {
        paths: next,
        anchor: prev.anchor && next.has(prev.anchor) ? prev.anchor : null,
      };
    });
  }, [rows]);
  const cursor = Math.min(activeIndex, Math.max(rows.length - 1, 0));
  const selectedCount = selection.paths.size;
  const multiSelected = selectedCount > 1;

  const estimateSize = useCallback(
    (index: number) => {
      const row = rows[index];
      if (!row || row.kind === "folder") return 30;
      const meta = noteMeta?.(row.path);
      const hasMeta =
        Boolean(meta?.category) || (meta?.tags?.length ?? 0) > 0;
      return hasMeta ? 48 : 30;
    },
    [rows, noteMeta],
  );

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize,
    overscan: 12,
    measureElement:
      typeof window !== "undefined" &&
      typeof window.ResizeObserver !== "undefined"
        ? (el) => el.getBoundingClientRect().height
        : undefined,
  });

  const stopDragScroll = useCallback(() => {
    dragScrollDir.current = 0;
    if (dragScrollRaf.current != null) {
      cancelAnimationFrame(dragScrollRaf.current);
      dragScrollRaf.current = null;
    }
  }, []);

  const tickDragScroll = useCallback(() => {
    const el = parentRef.current;
    const dir = dragScrollDir.current;
    if (!el || dir === 0) {
      dragScrollRaf.current = null;
      return;
    }
    el.scrollTop += dir * SCROLL_STEP;
    dragScrollRaf.current = requestAnimationFrame(tickDragScroll);
  }, []);

  const updateDragScroll = useCallback(
    (clientY: number) => {
      const el = parentRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      let dir = 0;
      if (clientY < rect.top + EDGE_PX) dir = -1;
      else if (clientY > rect.bottom - EDGE_PX) dir = 1;
      dragScrollDir.current = dir;
      if (dir !== 0 && dragScrollRaf.current == null) {
        dragScrollRaf.current = requestAnimationFrame(tickDragScroll);
      }
      if (dir === 0 && dragScrollRaf.current != null) {
        cancelAnimationFrame(dragScrollRaf.current);
        dragScrollRaf.current = null;
      }
    },
    [tickDragScroll],
  );

  useEffect(() => () => stopDragScroll(), [stopDragScroll]);

  const dropNotes = useCallback(
    (paths: string[], folderPath: string | null) => {
      if (paths.length === 0) return;
      if (onMoveNotes) onMoveNotes(paths, folderPath);
      else for (const from of paths) onMoveNote(from, folderPath);
    },
    [onMoveNote, onMoveNotes],
  );

  const runBulk = useCallback(
    (action: NoteTreeBulkAction, paths?: string[]) => {
      const list = paths ?? [...selectionRef.current.paths];
      if (list.length === 0 || !onBulkAction) return;
      onBulkAction(list, action);
    },
    [onBulkAction],
  );

  const openNoteMenu = useCallback(
    (path: string, x: number, y: number, selected: ReadonlySet<string>) => {
      if (!onNoteAction && !onBulkAction) return;
      const run = (action: NoteTreeNoteAction) => () => onNoteAction?.(path, action);
      const bulkPaths =
        selected.size > 1 && selected.has(path)
          ? [...selected]
          : [path];
      const items: ToolbarMenuItem[] = [];
      if (bulkPaths.length > 1 && onBulkAction) {
        const n = bulkPaths.length;
        items.push(
          {
            id: "bulk-move",
            label: t("notes.bulkMove"),
            onSelect: () => runBulk("move", bulkPaths),
          },
          {
            id: "bulk-tag",
            label: t("notes.bulkTag"),
            onSelect: () => runBulk("tag", bulkPaths),
          },
          {
            id: "bulk-untag",
            label: t("notes.bulkUntag"),
            onSelect: () => runBulk("untag", bulkPaths),
          },
          {
            id: "bulk-category",
            label: t("notes.bulkCategory"),
            onSelect: () => runBulk("category", bulkPaths),
          },
          {
            id: "bulk-pin",
            label: t("notes.bulkPin"),
            onSelect: () => runBulk("pin", bulkPaths),
          },
          {
            id: "bulk-unpin",
            label: t("notes.bulkUnpin"),
            onSelect: () => runBulk("unpin", bulkPaths),
          },
          {
            id: "bulk-export",
            label: t("notes.bulkExport"),
            onSelect: () => runBulk("export", bulkPaths),
          },
          {
            id: "bulk-trash",
            label: t("notes.bulkTrash"),
            onSelect: () => runBulk("trash", bulkPaths),
          },
        );
        setNoteMenu({
          x,
          y,
          label: t("notes.bulkMenuLabel", { count: n }),
          items,
        });
        return;
      }
      if (!onNoteAction) return;
      items.push(
        { id: "open", label: t("notes.open"), onSelect: run("open") },
        { id: "rename", label: t("common.rename"), onSelect: run("rename") },
        {
          id: "duplicate",
          label: t("common.duplicate"),
          onSelect: run("duplicate"),
        },
      );
      if (onRequestMove) {
        items.push({
          id: "move",
          label: t("notes.moveTo"),
          onSelect: () => onRequestMove(path),
        });
      }
      items.push(
        {
          id: "reveal",
          label: revealLabel ?? t("vault.showInFolder"),
          onSelect: run("reveal"),
        },
        {
          id: "delete",
          label: t("common.delete"),
          danger: true,
          onSelect: run("delete"),
        },
      );
      setNoteMenu({
        x,
        y,
        label: t("editor.noteActions"),
        items,
      });
    },
    [onBulkAction, onNoteAction, onRequestMove, revealLabel, runBulk],
  );

  const openMenuAt = useCallback(
    (path: string, x: number, y: number) => {
      if (!onNoteAction && !onBulkAction) return;
      const sel = selectionRef.current;
      if (!sel.paths.has(path)) {
        setSelection(selectOnlyNote(path));
        openNoteMenu(path, x, y, new Set([path]));
        return;
      }
      openNoteMenu(path, x, y, sel.paths);
    },
    [onBulkAction, onNoteAction, openNoteMenu],
  );

  const noteLongPress = useLongPress({
    onLongPress: (x, y) => {
      const path = longPressPathRef.current;
      if (!path) return;
      suppressClickRef.current = true;
      openMenuAt(path, x, y);
    },
    bindContextMenu: false,
  });

  const onFolderDragOver = (e: DragEvent, path: string) => {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    setDropTarget(path);
    updateDragScroll(e.clientY);
  };

  const pathsFromDrop = (e: DragEvent): string[] =>
    decodeNoteDragPaths(
      e.dataTransfer.getData(NOTE_DRAG_MULTI),
      e.dataTransfer.getData(NOTE_DRAG),
    );

  const onNoteClick = (
    e: ReactMouseEvent,
    path: string,
  ) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const mod = e.metaKey || e.ctrlKey;
    if (mod) {
      e.preventDefault();
      setSelection((prev) => toggleNotePath(prev, path));
      return;
    }
    if (e.shiftKey) {
      e.preventDefault();
      setSelection((prev) => selectNoteRange(rows, prev, path));
      return;
    }
    setSelection(selectionAfterOpen(path, { touch: formFactor === "phone" }));
    onSelectFolder(
      path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : null,
    );
    onOpenNote(path);
  };

  const onTreeKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (
      onNoteAction &&
      (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey))
    ) {
      const row = rows[cursor];
      if (row?.kind === "note") {
        e.preventDefault();
        const el = document.getElementById(rowId(row));
        const rect = el?.getBoundingClientRect();
        openNoteMenu(
          row.path,
          rect ? rect.left + Math.min(24, rect.width * 0.35) : 24,
          rect ? rect.bottom : 24,
          selectionRef.current.paths,
        );
      }
      return;
    }
    const mod = e.metaKey || e.ctrlKey;
    if (mod && (e.key === "a" || e.key === "A")) {
      e.preventDefault();
      setSelection(selectAllVisibleNotes(rows));
      return;
    }
    if (e.altKey || (mod && e.key !== "Escape")) return;
    const rtl = document.documentElement.dir === "rtl";
    const res = treeKeyAction(rows, cursor, e.key, expanded, rtl, {
      shift: e.shiftKey,
    });
    if (!res.handled) return;
    e.preventDefault();
    if (res.clearSelection) {
      setSelection(clearTreeSelection());
      return;
    }
    if (res.selectAll) {
      setSelection(selectAllVisibleNotes(rows));
      return;
    }
    if (res.toggleSelect) {
      setSelection((prev) => toggleNotePath(prev, res.toggleSelect!));
    }
    if (res.active != null) {
      setActiveIndex(res.active);
      virtualizer.scrollToIndex(res.active, { align: "auto" });
    }
    if (res.rangeTo != null) {
      const target = rows[res.rangeTo];
      if (target) {
        const toPath =
          target.kind === "note"
            ? target.path
            : rows
                .slice(0, res.rangeTo + 1)
                .reverse()
                .find((r) => r.kind === "note")?.path;
        if (toPath) {
          setSelection((prev) => {
            const withAnchor =
              prev.anchor == null
                ? {
                    ...prev,
                    anchor:
                      rows[cursor]?.kind === "note"
                        ? rows[cursor].path
                        : prev.anchor,
                  }
                : prev;
            return selectNoteRange(rows, withAnchor, toPath);
          });
        }
      }
    }
    if (res.toggle) onToggleExpand(res.toggle);
    if (res.selectFolder) onSelectFolder(res.selectFolder);
    if (res.open) {
      setSelection(selectOnlyNote(res.open));
      onSelectFolder(
        res.open.includes("/")
          ? res.open.slice(0, res.open.lastIndexOf("/"))
          : null,
      );
      onOpenNote(res.open);
    }
    if (res.move) {
      const paths =
        selectionRef.current.paths.size > 1 &&
        selectionRef.current.paths.has(res.move)
          ? [...selectionRef.current.paths]
          : [res.move];
      if (paths.length > 1) runBulk("move", paths);
      else onRequestMove?.(res.move);
    }
  };

  const renderRow = (row: FlatTreeRow) => {
    if (row.kind === "folder") {
      const isOpen = expanded.has(row.path);
      const selected = selectedFolderPath === row.path;
      const isDrop = dropTarget === row.path;
      return (
        <div
          className={`tree-row folder${selected ? " selected" : ""}${
            isDrop ? " drop-target" : ""
          }`}
          style={{ paddingInlineStart: rowPad(row.depth) }}
          onClick={() => onSelectFolder(row.path)}
          onDragOver={(e) => onFolderDragOver(e, row.path)}
          onDragLeave={() =>
            setDropTarget((cur) => (cur === row.path ? null : cur))
          }
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            stopDragScroll();
            setDropTarget(null);
            dropNotes(pathsFromDrop(e), row.path);
          }}
        >
          <button
            type="button"
            tabIndex={-1}
            className="tree-chevron"
            aria-label={isOpen ? t("common.collapse") : t("common.expand")}
            onClick={(e) => {
              e.stopPropagation();
              onToggleExpand(row.path);
            }}
          >
            {isOpen ? (
              <ChevronDown size={14} strokeWidth={1.75} aria-hidden />
            ) : (
              <ChevronRight size={14} strokeWidth={1.75} aria-hidden className="rtl-flip" />
            )}
          </button>
          <span className="tree-kind-icon" aria-hidden>
            {isOpen ? (
              <FolderOpen size={14} strokeWidth={1.75} />
            ) : (
              <Folder size={14} strokeWidth={1.75} />
            )}
          </span>
          <span className="tree-label">{row.name}</span>
          {(() => {
            const rollup = folderRollup?.(row.path);
            if (!rollup || rollup.open <= 0) return null;
            const title = folderRollupTitle?.(rollup) ?? String(rollup.open);
            return (
              <button
                type="button"
                tabIndex={-1}
                className={`tree-rollup-badge${
                  rollup.overdue > 0 ? " has-overdue" : ""
                }`}
                title={title}
                aria-label={title}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenFolderRollup?.(row.path);
                }}
              >
                {rollup.open}
              </button>
            );
          })()}
        </div>
      );
    }

    const meta = noteMeta?.(row.path);
    const isMulti = selection.paths.has(row.path);
    return (
      <button
        type="button"
        tabIndex={-1}
        className={`tree-row note${row.path === activePath ? " active" : ""}${
          isMulti ? " multi-selected" : ""
        }`}
        style={{ paddingInlineStart: rowPad(row.depth) }}
        draggable={allowHtml5Drag}
        onDragStart={
          allowHtml5Drag
            ? (e) => {
                const sel = selectionRef.current.paths;
                const paths =
                  sel.size > 1 && sel.has(row.path) ? [...sel] : [row.path];
                e.dataTransfer.setData(NOTE_DRAG, paths[0] ?? row.path);
                e.dataTransfer.setData(
                  NOTE_DRAG_MULTI,
                  encodeNoteDragPaths(paths),
                );
                e.dataTransfer.effectAllowed = "move";
              }
            : undefined
        }
        onDragEnd={
          allowHtml5Drag
            ? () => {
                stopDragScroll();
                setDropTarget(null);
              }
            : undefined
        }
        onClick={(e) => onNoteClick(e, row.path)}
        onPointerDown={(e) => {
          longPressPathRef.current = row.path;
          noteLongPress.onPointerDown(e);
        }}
        onPointerMove={noteLongPress.onPointerMove}
        onPointerUp={noteLongPress.onPointerUp}
        onPointerCancel={noteLongPress.onPointerCancel}
        onContextMenu={(e) => {
          if (!onNoteAction && !onBulkAction) return;
          e.preventDefault();
          e.stopPropagation();
          openMenuAt(row.path, e.clientX, e.clientY);
        }}
      >
        <span className="tree-chevron spacer" aria-hidden />
        <span className="tree-kind-icon" aria-hidden>
          <FileText size={14} strokeWidth={1.75} />
        </span>
        <span className="tree-note-body">
          <span className="note-item-title">{row.name}</span>
          {(meta?.category || (meta?.tags?.length ?? 0) > 0) && (
            <span className="note-item-meta">
              {meta?.category && (
                <span className="pill tiny">{meta.category}</span>
              )}
              {meta?.tags?.slice(0, 3).map((tag) => (
                <span key={tag} className="pill tiny">
                  #{tag}
                </span>
              ))}
            </span>
          )}
        </span>
      </button>
    );
  };

  const virtualItems = virtualizer.getVirtualItems();

  return (
    <div className="note-tree">
      {selectedCount > 0 && (
        <div
          className="note-tree-selection-bar"
          role="status"
          aria-live="polite">
          <span className="note-tree-selection-count">
            {t("notes.selectedCount", { count: selectedCount })}
          </span>
          {onBulkAction && (
            <span className="note-tree-selection-actions">
              <button type="button" className="btn btn-ghost tiny" onClick={() => runBulk("move")}>
                {t("notes.bulkMove")}
              </button>
              <button type="button" className="btn btn-ghost tiny" onClick={() => runBulk("tag")}>
                {t("notes.bulkTag")}
              </button>
              <button type="button" className="btn btn-ghost tiny" onClick={() => runBulk("trash")}>
                {t("notes.bulkTrash")}
              </button>
              <button type="button" className="btn btn-ghost tiny" onClick={() => runBulk("export")}>
                {t("notes.bulkExport")}
              </button>
            </span>
          )}
          <button
            type="button"
            className="btn btn-ghost tiny note-tree-selection-clear"
            aria-label={t("notes.clearSelection")}
            onClick={() => setSelection(clearTreeSelection())}
          >
            <X size={14} strokeWidth={1.75} aria-hidden />
          </button>
        </div>
      )}
      <div
        className={`tree-row root-drop${dropTarget === "" ? " drop-target" : ""}${
          selectedFolderPath === null ? " selected" : ""
        }`}
        onClick={() => onSelectFolder(null)}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          setDropTarget("");
        }}
        onDragLeave={() =>
          setDropTarget((cur) => (cur === "" ? null : cur))
        }
        onDrop={(e) => {
          e.preventDefault();
          stopDragScroll();
          setDropTarget(null);
          dropNotes(pathsFromDrop(e), null);
        }}
      >
        <span className="tree-kind-icon" aria-hidden>
          <House size={14} strokeWidth={1.75} />
        </span>
        <span className="tree-label muted">{t("notes.vaultRoot")}</span>
      </div>

      <div
        ref={parentRef}
        className="note-tree-scroll"
        role="tree"
        aria-label={t("notes.treeLabel")}
        aria-multiselectable="true"
        tabIndex={0}
        aria-activedescendant={rows[cursor] ? rowId(rows[cursor]) : undefined}
        onKeyDown={onTreeKeyDown}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          updateDragScroll(e.clientY);
        }}
        onDrop={(e) => {
          e.preventDefault();
          stopDragScroll();
          setDropTarget(null);
          dropNotes(pathsFromDrop(e), null);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) {
            setDropTarget(null);
          }
        }}
      >
        <div
          className="note-tree-virt"
          style={{ height: Math.max(virtualizer.getTotalSize(), 0) }}
        >
          {virtualItems.map((item) => {
            const row = rows[item.index];
            if (!row) return null;
            const ariaSelected =
              row.kind === "note"
                ? selection.paths.has(row.path) ||
                  (!multiSelected && row.path === activePath)
                : selectedFolderPath === row.path;
            return (
              <div
                key={row.kind === "folder" ? `f:${row.path}` : `n:${row.path}`}
                data-index={item.index}
                ref={virtualizer.measureElement}
                id={rowId(row)}
                role="treeitem"
                aria-level={row.depth + 1}
                aria-expanded={row.kind === "folder" ? expanded.has(row.path) : undefined}
                aria-selected={ariaSelected}
                onMouseDown={() => setActiveIndex(item.index)}
                className={`note-tree-virt-row${item.index === cursor ? " kb-active" : ""}`}
                style={{
                  transform: `translateY(${item.start}px)`,
                }}
              >
                {renderRow(row)}
              </div>
            );
          })}
        </div>
      </div>
      <ContextMenu state={noteMenu} onClose={() => setNoteMenu(null)} />
    </div>
  );
}

/** Memoized: re-renders only when its props change, not on every keystroke (#51). */
export const NoteTree = memo(NoteTreeImpl);
