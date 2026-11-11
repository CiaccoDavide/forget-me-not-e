/**
 * Notes flyout anchored to the collapsed-rail Notes icon (#152).
 */
import { FilePlus, Pin } from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useTranslation } from "react-i18next";
import {
  NoteTree,
  type NoteTreeBulkAction,
  type NoteTreeNoteAction,
} from "../NoteTree";
import { recentNotePaths } from "../modeNav";
import type { ProjectRollup } from "../../tasks/rollup";
import type { TreeNode } from "../../vault/tree";

export type NotesFlyoutProps = {
  open: boolean;
  anchorRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  filter: string;
  onFilterChange: (value: string) => void;
  onNewNote: () => void;
  pinnedNotes: string[];
  navStack: string[];
  noteName: (path: string) => string;
  onOpenNote: (path: string) => void;
  onTogglePin: (path: string) => void;
  tree: TreeNode[];
  activePath: string | null;
  selectedFolderPath: string | null;
  expanded: Set<string>;
  onToggleExpand: (folderPath: string) => void;
  onSelectFolder: (folderPath: string | null) => void;
  onMoveNote: (from: string, folderPath: string | null) => void;
  onMoveNotes?: (from: string[], folderPath: string | null) => void;
  noteMeta?: (
    path: string,
  ) => { category?: string | null; tags?: string[] } | undefined;
  folderRollup?: (path: string) => ProjectRollup | undefined;
  folderRollupTitle?: (rollup: ProjectRollup) => string;
  onOpenFolderRollup?: (path: string) => void;
  onRequestMove?: (path: string) => void;
  onNoteAction?: (path: string, action: NoteTreeNoteAction) => void;
  onBulkAction?: (paths: string[], action: NoteTreeBulkAction) => void;
  revealLabel?: string;
};

export function NotesFlyout({
  open,
  anchorRef,
  onClose,
  filter,
  onFilterChange,
  onNewNote,
  pinnedNotes,
  navStack,
  noteName,
  onOpenNote,
  onTogglePin,
  tree,
  activePath,
  selectedFolderPath,
  expanded,
  onToggleExpand,
  onSelectFolder,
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
}: NotesFlyoutProps) {
  const { t } = useTranslation();
  const panelRef = useRef<HTMLDivElement>(null);
  const filterRef = useRef<HTMLInputElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; maxHeight: number }>({
    top: 0,
    left: 0,
    maxHeight: 480,
  });

  const recent = useMemo(
    () =>
      recentNotePaths(navStack, {
        exclude: pinnedNotes,
        limit: 15,
      }),
    [navStack, pinnedNotes],
  );

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const r = anchor.getBoundingClientRect();
      const rtl = document.documentElement.dir === "rtl";
      const gap = 8;
      const width = Math.min(320, window.innerWidth - 16);
      let left = rtl ? r.left - gap - width : r.right + gap;
      if (left < 8) left = 8;
      if (left + width > window.innerWidth - 8) {
        left = Math.max(8, window.innerWidth - 8 - width);
      }
      const top = Math.max(8, Math.min(r.top, window.innerHeight - 120));
      const maxHeight = Math.max(200, window.innerHeight - top - 16);
      setPos({ top, left, maxHeight });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open, anchorRef]);

  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => filterRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        anchorRef.current?.focus();
      }
    };
    const onPointer = (e: MouseEvent) => {
      const panel = panelRef.current;
      const anchor = anchorRef.current;
      const target = e.target as Node | null;
      if (!target) return;
      if (panel?.contains(target) || anchor?.contains(target)) return;
      onClose();
      anchorRef.current?.focus();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onPointer, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onPointer, true);
    };
  }, [open, onClose, anchorRef]);

  if (!open) return null;

  const openAndClose = (path: string) => {
    onOpenNote(path);
    onClose();
    anchorRef.current?.focus();
  };

  return (
    <div
      ref={panelRef}
      className="notes-flyout"
      role="dialog"
      aria-label={t("sidebar.notesFlyout")}
      style={{
        top: pos.top,
        left: pos.left,
        maxHeight: pos.maxHeight,
        width: Math.min(320, window.innerWidth - 16),
      }}
    >
      <div className="notes-flyout-toolbar">
        <input
          ref={filterRef}
          className="field"
          placeholder={t("vault.filterNotes")}
          value={filter}
          onChange={(e) => onFilterChange(e.target.value)}
          aria-label={t("vault.filterNotes")}
        />
        <button
          type="button"
          className="btn btn-ghost btn-icon"
          title={t("vault.newNote")}
          aria-label={t("vault.newNote")}
          onClick={() => {
            onNewNote();
            onClose();
          }}
        >
          <FilePlus size={16} strokeWidth={1.75} aria-hidden />
        </button>
      </div>
      {pinnedNotes.length > 0 && (
        <div className="notes-flyout-section">
          <div className="notes-flyout-section-title">{t("notes.pinned")}</div>
          {pinnedNotes.map((path) => (
            <div key={path} className="notes-flyout-row">
              <button
                type="button"
                className={`notes-flyout-note${activePath === path ? " active" : ""}`}
                onClick={() => openAndClose(path)}
              >
                <Pin size={12} strokeWidth={1.75} aria-hidden />
                <span>{noteName(path)}</span>
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                title={t("notes.unpin")}
                aria-label={t("notes.unpin")}
                onClick={() => onTogglePin(path)}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
      {recent.length > 0 && (
        <div className="notes-flyout-section">
          <div className="notes-flyout-section-title">{t("notes.recent")}</div>
          {recent.map((path) => (
            <button
              key={path}
              type="button"
              className={`notes-flyout-note${activePath === path ? " active" : ""}`}
              onClick={() => openAndClose(path)}
            >
              <span>{noteName(path)}</span>
            </button>
          ))}
        </div>
      )}
      <div className="notes-flyout-tree">
        <NoteTree
          nodes={tree}
          activePath={activePath}
          selectedFolderPath={selectedFolderPath}
          expanded={expanded}
          onToggleExpand={onToggleExpand}
          onSelectFolder={onSelectFolder}
          onOpenNote={openAndClose}
          onMoveNote={onMoveNote}
          onMoveNotes={onMoveNotes}
          noteMeta={noteMeta}
          folderRollup={folderRollup}
          folderRollupTitle={folderRollupTitle}
          onOpenFolderRollup={onOpenFolderRollup}
          onRequestMove={onRequestMove}
          onNoteAction={onNoteAction}
          onBulkAction={onBulkAction}
          revealLabel={revealLabel}
        />
      </div>
    </div>
  );
}
