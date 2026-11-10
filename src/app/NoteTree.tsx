import { t } from "../i18n";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  House,
} from "lucide-react";
import {
  memo,
  type DragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ContextMenu, type ContextMenuState } from "../ui/ContextMenu";
import type { ToolbarMenuItem } from "../ui/ToolbarMenu";
import { treeKeyAction } from "./treeKeys";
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

type Props = {
  nodes: TreeNode[];
  activePath: string | null;
  selectedFolderPath: string | null;
  expanded: Set<string>;
  onToggleExpand: (folderPath: string) => void;
  onSelectFolder: (folderPath: string | null) => void;
  onOpenNote: (path: string) => void;
  onMoveNote: (from: string, folderPath: string | null) => void;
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
  /** Platform-specific “Show in Finder/Explorer” label. */
  revealLabel?: string;
};

/** Stable DOM id for a row (target of aria-activedescendant). */
function rowId(row: FlatTreeRow): string {
  return `tree-${row.kind}-${encodeURIComponent(row.path)}`;
}

const NOTE_DRAG = "application/x-forgetmenote-path";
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
  noteMeta,
  folderRollup,
  folderRollupTitle,
  onOpenFolderRollup,
  onRequestMove,
  onNoteAction,
  revealLabel,
}: Props) {
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [noteMenu, setNoteMenu] = useState<ContextMenuState | null>(null);
  const parentRef = useRef<HTMLDivElement | null>(null);
  const dragScrollRaf = useRef<number | null>(null);
  const dragScrollDir = useRef(0);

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
  const cursor = Math.min(activeIndex, Math.max(rows.length - 1, 0));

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

  const openNoteMenu = useCallback(
    (path: string, x: number, y: number) => {
      if (!onNoteAction) return;
      const run = (action: NoteTreeNoteAction) => () => onNoteAction(path, action);
      const items: ToolbarMenuItem[] = [
        { id: "open", label: t("notes.open"), onSelect: run("open") },
        { id: "rename", label: t("common.rename"), onSelect: run("rename") },
        {
          id: "duplicate",
          label: t("common.duplicate"),
          onSelect: run("duplicate"),
        },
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
      ];
      setNoteMenu({
        x,
        y,
        label: t("editor.noteActions"),
        items,
      });
    },
    [onNoteAction, revealLabel],
  );

  const onFolderDragOver = (e: DragEvent, path: string) => {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    setDropTarget(path);
    updateDragScroll(e.clientY);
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
        );
      }
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const rtl = document.documentElement.dir === "rtl";
    const res = treeKeyAction(rows, cursor, e.key, expanded, rtl);
    if (!res.handled) return;
    e.preventDefault();
    if (res.active != null) {
      setActiveIndex(res.active);
      virtualizer.scrollToIndex(res.active, { align: "auto" });
    }
    if (res.toggle) onToggleExpand(res.toggle);
    if (res.selectFolder) onSelectFolder(res.selectFolder);
    if (res.open) {
      onSelectFolder(res.open.includes("/") ? res.open.slice(0, res.open.lastIndexOf("/")) : null);
      onOpenNote(res.open);
    }
    if (res.move) onRequestMove?.(res.move);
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
            const from = e.dataTransfer.getData(NOTE_DRAG);
            if (from) onMoveNote(from, row.path);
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
    return (
      <button
        type="button"
        tabIndex={-1}
        className={`tree-row note${row.path === activePath ? " active" : ""}`}
        style={{ paddingInlineStart: rowPad(row.depth) }}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(NOTE_DRAG, row.path);
          e.dataTransfer.effectAllowed = "move";
        }}
        onDragEnd={() => {
          stopDragScroll();
          setDropTarget(null);
        }}
        onClick={() => {
          onSelectFolder(
            row.path.includes("/")
              ? row.path.slice(0, row.path.lastIndexOf("/"))
              : null,
          );
          onOpenNote(row.path);
        }}
        onContextMenu={(e) => {
          if (!onNoteAction) return;
          e.preventDefault();
          e.stopPropagation();
          openNoteMenu(row.path, e.clientX, e.clientY);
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
              {meta?.tags?.slice(0, 3).map((t) => (
                <span key={t} className="pill tiny">
                  #{t}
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
          const from = e.dataTransfer.getData(NOTE_DRAG);
          if (from) onMoveNote(from, null);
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
          const from = e.dataTransfer.getData(NOTE_DRAG);
          if (from) onMoveNote(from, null);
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
            return (
              <div
                key={row.kind === "folder" ? `f:${row.path}` : `n:${row.path}`}
                data-index={item.index}
                ref={virtualizer.measureElement}
                id={rowId(row)}
                role="treeitem"
                aria-level={row.depth + 1}
                aria-expanded={row.kind === "folder" ? expanded.has(row.path) : undefined}
                aria-selected={
                  row.kind === "note" ? row.path === activePath : selectedFolderPath === row.path
                }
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
