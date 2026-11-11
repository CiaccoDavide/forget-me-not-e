/**
 * Collapsed sidebar icon rail (#152) with user-pinned modes (#127).
 */
import { FilePlus, FileText, Search } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
} from "react";
import { useTranslation } from "react-i18next";
import {
  MODE_NAV_BY_ID,
  MODE_NAV_RAIL,
  MODE_NAV_SETTINGS,
  type ModeNavBadgeCtx,
  type ModeNavEntry,
} from "../modeNav";
import {
  DEFAULT_PINNED_MODES,
  movePinnedMode,
  togglePinnedMode,
} from "../pinnedModes";
import { ContextMenu, type ContextMenuState } from "../../ui/ContextMenu";
import type { ToolbarMenuItem } from "../../ui/ToolbarMenu";
import type { PerspectiveMainMode } from "../../vault/types";

export type SidebarRailProps = {
  activeMode: PerspectiveMainMode | string;
  badges?: ModeNavBadgeCtx;
  /** Pinned mode ids in rail order (#127). */
  pinnedModes?: PerspectiveMainMode[];
  onPinnedModesChange?: (next: PerspectiveMainMode[]) => void;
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

function buildMiddleItems(pins: PerspectiveMainMode[]): RailItem[] {
  const items: RailItem[] = [
    { kind: "action", id: "newNote" },
    { kind: "action", id: "quickOpen" },
  ];
  const ordered =
    pins.length > 0
      ? pins
      : (DEFAULT_PINNED_MODES as PerspectiveMainMode[]);
  for (const id of ordered) {
    if (id === "note") {
      items.push({ kind: "action", id: "notes" });
      continue;
    }
    const entry = MODE_NAV_BY_ID[id];
    if (entry && entry.id !== "settings") {
      items.push({ kind: "mode", entry });
    }
  }
  return items;
}

export function SidebarRail({
  activeMode,
  badges = {},
  pinnedModes = DEFAULT_PINNED_MODES,
  onPinnedModesChange,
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
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const middleItems = useMemo(
    () => buildMiddleItems(pinnedModes),
    [pinnedModes],
  );
  const allItems: RailItem[] = useMemo(
    () => [
      { kind: "action", id: "expand" },
      ...middleItems,
      { kind: "mode", entry: MODE_NAV_SETTINGS },
    ],
    [middleItems],
  );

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
      activate(allItems[idx]!);
      return;
    }
    let next: number | null = null;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") {
      next = (idx + 1) % allItems.length;
    } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
      next = (idx - 1 + allItems.length) % allItems.length;
    } else if (e.key === "Home") {
      next = 0;
    } else if (e.key === "End") {
      next = allItems.length - 1;
    }
    if (next == null) return;
    e.preventDefault();
    setFocusIdx(next);
    btnRefs.current[next]?.focus();
  };

  useEffect(() => {
    const active = allItems.findIndex((item) => {
      if (item.kind === "action" && item.id === "notes") {
        return activeMode === "note";
      }
      return item.kind === "mode" && item.entry.id === activeMode;
    });
    if (active >= 0) setFocusIdx(active);
  }, [activeMode, allItems]);

  const badgeText = (entry: ModeNavEntry) => {
    const raw = entry.badge?.(badges);
    if (raw == null || raw === "") return null;
    return String(raw);
  };

  const renderBadge = (entry: ModeNavEntry) => {
    const raw = badgeText(entry);
    if (raw == null) return null;
    return (
      <span className="sidebar-rail-badge" aria-hidden>
        {raw}
      </span>
    );
  };

  const modeTitle = (entry: ModeNavEntry) => {
    const name = t(entry.labelKey);
    const badge = badgeText(entry);
    const withBadge =
      badge != null ? t("sidebar.railBadgeTitle", { name, badge }) : name;
    if (entry.shortcutKey) {
      return `${withBadge} (${t(entry.shortcutKey)})`;
    }
    return withBadge;
  };

  const openPinMenu = (
    e: ReactMouseEvent,
    modeId: PerspectiveMainMode,
  ) => {
    if (!onPinnedModesChange) return;
    e.preventDefault();
    e.stopPropagation();
    const pinned = pinnedModes.includes(modeId);
    const items: ToolbarMenuItem[] = [
      {
        id: "toggle-pin",
        label: pinned ? t("sidebar.unpinMode") : t("sidebar.pinMode"),
        onSelect: () =>
          onPinnedModesChange(togglePinnedMode(pinnedModes, modeId)),
      },
    ];
    if (pinned) {
      items.push(
        {
          id: "move-up",
          label: t("sidebar.moveModeUp"),
          disabled: pinnedModes.indexOf(modeId) <= 0,
          onSelect: () =>
            onPinnedModesChange(movePinnedMode(pinnedModes, modeId, -1)),
        },
        {
          id: "move-down",
          label: t("sidebar.moveModeDown"),
          disabled:
            pinnedModes.indexOf(modeId) >= pinnedModes.length - 1,
          onSelect: () =>
            onPinnedModesChange(movePinnedMode(pinnedModes, modeId, 1)),
        },
      );
    }
    // Offer pinning modes that are not on the rail yet.
    const unpinned = MODE_NAV_RAIL.filter((e) => !pinnedModes.includes(e.id));
    for (const entry of unpinned.slice(0, 6)) {
      items.push({
        id: `pin-${entry.id}`,
        label: t("sidebar.pinNamed", { name: t(entry.labelKey) }),
        onSelect: () =>
          onPinnedModesChange(togglePinnedMode(pinnedModes, entry.id)),
      });
    }
    setMenu({
      x: e.clientX,
      y: e.clientY,
      label: t("sidebar.railMenu"),
      items,
    });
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
          onContextMenu={(e) => openPinMenu(e, "note")}
        >
          <FileText size={18} strokeWidth={1.75} aria-hidden />
        </button>
      );
    }
    if (item.kind === "mode") {
      const { entry } = item;
      const active = activeMode === entry.id;
      const Icon = entry.icon;
      const badge = badgeText(entry);
      const aria =
        badge != null
          ? t("sidebar.railBadgeTitle", {
              name: t(entry.labelKey),
              badge,
            })
          : t(entry.labelKey);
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
          aria-label={aria}
          aria-current={active ? "page" : undefined}
          onClick={() => activate(item)}
          onKeyDown={(e) => onKeyDown(e, idx)}
          onContextMenu={
            entry.id !== "settings"
              ? (e) => openPinMenu(e, entry.id)
              : undefined
          }
        >
          <Icon size={18} strokeWidth={1.75} aria-hidden />
          {renderBadge(entry)}
        </button>
      );
    }
    return null;
  };

  const settingsIdx = allItems.length - 1;

  return (
    <nav className="sidebar-rail" aria-labelledby={labelId}>
      <span id={labelId} className="visually-hidden">
        {t("sidebar.railLabel")}
      </span>
      <div className="sidebar-rail-header">
        {renderButton(allItems[0]!, 0)}
      </div>
      <div className="sidebar-rail-scroll">
        {middleItems.map((item, i) => renderButton(item, i + 1))}
      </div>
      <div className="sidebar-rail-footer">
        {renderButton(allItems[settingsIdx]!, settingsIdx)}
      </div>
      <ContextMenu state={menu} onClose={() => setMenu(null)} />
    </nav>
  );
}
