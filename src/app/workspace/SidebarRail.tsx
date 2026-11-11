/**
 * Collapsed sidebar icon rail (#152).
 */
import { FilePlus, FileText, Search } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from "react";
import { useTranslation } from "react-i18next";
import {
  MODE_NAV_RAIL,
  MODE_NAV_SETTINGS,
  type ModeNavBadgeCtx,
  type ModeNavEntry,
} from "../modeNav";
import type { PerspectiveMainMode } from "../../vault/types";

export type SidebarRailProps = {
  activeMode: PerspectiveMainMode | string;
  badges?: ModeNavBadgeCtx;
  notesFlyoutOpen: boolean;
  onExpand: () => void;
  onSelectMode: (mode: PerspectiveMainMode) => void;
  onToggleNotesFlyout: () => void;
  onNewNote: () => void;
  onQuickOpen: () => void;
  notesButtonRef?: RefObject<HTMLButtonElement | null>;
};

type RailItem =
  | { kind: "action"; id: "expand" | "newNote" | "quickOpen" | "notes" }
  | { kind: "mode"; entry: ModeNavEntry };

function buildMiddleItems(): RailItem[] {
  const items: RailItem[] = [
    { kind: "action", id: "newNote" },
    { kind: "action", id: "quickOpen" },
  ];
  for (const entry of MODE_NAV_RAIL) {
    if (entry.id === "note") {
      items.push({ kind: "action", id: "notes" });
    } else {
      items.push({ kind: "mode", entry });
    }
  }
  return items;
}

const MIDDLE_ITEMS = buildMiddleItems();
const ALL_ITEMS: RailItem[] = [
  { kind: "action", id: "expand" },
  ...MIDDLE_ITEMS,
  { kind: "mode", entry: MODE_NAV_SETTINGS },
];

export function SidebarRail({
  activeMode,
  badges = {},
  notesFlyoutOpen,
  onExpand,
  onSelectMode,
  onToggleNotesFlyout,
  onNewNote,
  onQuickOpen,
  notesButtonRef,
}: SidebarRailProps) {
  const { t } = useTranslation();
  const labelId = useId();
  const [focusIdx, setFocusIdx] = useState(0);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const activate = useCallback(
    (item: RailItem) => {
      if (item.kind === "action") {
        if (item.id === "expand") onExpand();
        else if (item.id === "newNote") onNewNote();
        else if (item.id === "quickOpen") onQuickOpen();
        else onToggleNotesFlyout();
        return;
      }
      onSelectMode(item.entry.id);
    },
    [onExpand, onNewNote, onQuickOpen, onSelectMode, onToggleNotesFlyout],
  );

  const onKeyDown = (e: ReactKeyboardEvent, idx: number) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      activate(ALL_ITEMS[idx]!);
      return;
    }
    let next: number | null = null;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") {
      next = (idx + 1) % ALL_ITEMS.length;
    } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
      next = (idx - 1 + ALL_ITEMS.length) % ALL_ITEMS.length;
    } else if (e.key === "Home") {
      next = 0;
    } else if (e.key === "End") {
      next = ALL_ITEMS.length - 1;
    }
    if (next == null) return;
    e.preventDefault();
    setFocusIdx(next);
    btnRefs.current[next]?.focus();
  };

  useEffect(() => {
    const active = ALL_ITEMS.findIndex((item) => {
      if (item.kind === "action" && item.id === "notes") {
        return activeMode === "note";
      }
      return item.kind === "mode" && item.entry.id === activeMode;
    });
    if (active >= 0) setFocusIdx(active);
  }, [activeMode]);

  const renderBadge = (entry: ModeNavEntry) => {
    const raw = entry.badge?.(badges);
    if (raw == null || raw === "") return null;
    return (
      <span className="sidebar-rail-badge" aria-hidden>
        {raw}
      </span>
    );
  };

  const modeTitle = (entry: ModeNavEntry) => {
    const name = t(entry.labelKey);
    if (entry.shortcutKey) {
      return `${name} (${t(entry.shortcutKey)})`;
    }
    return name;
  };

  const renderButton = (item: RailItem, idx: number) => {
    const tabIndex = idx === focusIdx ? 0 : -1;
    if (item.kind === "action" && item.id === "expand") {
      return (
        <button
          key="expand"
          type="button"
          ref={(el) => {
            btnRefs.current[idx] = el;
          }}
          className="sidebar-rail-btn sidebar-rail-expand"
          tabIndex={tabIndex}
          title={`${t("sidebar.show")} (${t("sidebar.toggleKeys")})`}
          aria-label={t("sidebar.show")}
          onClick={onExpand}
          onKeyDown={(e) => onKeyDown(e, idx)}
        >
          <img
            className="sidebar-rail-logo"
            src="/brand-flower.png"
            alt=""
            width={22}
            height={22}
            aria-hidden
          />
          <span className="sidebar-rail-expand-icon rtl-flip" aria-hidden>
            ›
          </span>
        </button>
      );
    }
    if (item.kind === "action" && item.id === "newNote") {
      return (
        <button
          key="newNote"
          type="button"
          ref={(el) => {
            btnRefs.current[idx] = el;
          }}
          className="sidebar-rail-btn"
          tabIndex={tabIndex}
          title={t("vault.newNote")}
          aria-label={t("vault.newNote")}
          onClick={onNewNote}
          onKeyDown={(e) => onKeyDown(e, idx)}
        >
          <FilePlus size={18} strokeWidth={1.75} aria-hidden />
        </button>
      );
    }
    if (item.kind === "action" && item.id === "quickOpen") {
      return (
        <button
          key="quickOpen"
          type="button"
          ref={(el) => {
            btnRefs.current[idx] = el;
          }}
          className="sidebar-rail-btn"
          tabIndex={tabIndex}
          title={t("shortcuts.quickOpen")}
          aria-label={t("shortcuts.quickOpen")}
          onClick={onQuickOpen}
          onKeyDown={(e) => onKeyDown(e, idx)}
        >
          <Search size={18} strokeWidth={1.75} aria-hidden />
        </button>
      );
    }
    if (item.kind === "action" && item.id === "notes") {
      const active = activeMode === "note";
      return (
        <button
          key="notes"
          type="button"
          ref={(el) => {
            btnRefs.current[idx] = el;
            if (notesButtonRef) {
              (
                notesButtonRef as { current: HTMLButtonElement | null }
              ).current = el;
            }
          }}
          className={`sidebar-rail-btn${active ? " active" : ""}${notesFlyoutOpen ? " open" : ""}`}
          tabIndex={tabIndex}
          title={t("common.notes")}
          aria-label={t("common.notes")}
          aria-haspopup="dialog"
          aria-expanded={notesFlyoutOpen}
          aria-current={active ? "page" : undefined}
          onClick={onToggleNotesFlyout}
          onKeyDown={(e) => onKeyDown(e, idx)}
        >
          <FileText size={18} strokeWidth={1.75} aria-hidden />
        </button>
      );
    }
    if (item.kind === "mode") {
      const { entry } = item;
      const active = activeMode === entry.id;
      const Icon = entry.icon;
      return (
        <button
          key={entry.id}
          type="button"
          ref={(el) => {
            btnRefs.current[idx] = el;
          }}
          className={`sidebar-rail-btn${active ? " active" : ""}`}
          tabIndex={tabIndex}
          title={modeTitle(entry)}
          aria-label={t(entry.labelKey)}
          aria-current={active ? "page" : undefined}
          onClick={() => activate(item)}
          onKeyDown={(e) => onKeyDown(e, idx)}
        >
          <Icon size={18} strokeWidth={1.75} aria-hidden />
          {renderBadge(entry)}
        </button>
      );
    }
    return null;
  };

  const settingsIdx = ALL_ITEMS.length - 1;

  return (
    <nav className="sidebar-rail" aria-labelledby={labelId}>
      <span id={labelId} className="visually-hidden">
        {t("sidebar.railLabel")}
      </span>
      <div className="sidebar-rail-header">
        {renderButton(ALL_ITEMS[0]!, 0)}
      </div>
      <div className="sidebar-rail-scroll">
        {MIDDLE_ITEMS.map((item, i) => renderButton(item, i + 1))}
      </div>
      <div className="sidebar-rail-footer">
        {renderButton(ALL_ITEMS[settingsIdx]!, settingsIdx)}
      </div>
    </nav>
  );
}
