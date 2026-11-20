/**
 * Phone bottom navigation (#139) — pinned modes + More + new note.
 * Quick capture entry when `shareTarget` (#144).
 */
import { FilePlus, Inbox, MoreHorizontal } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { pushBackDismiss } from "../phoneBack";
import {
  MODE_NAV_BY_ID,
  MODE_NAV_RAIL,
  MODE_NAV_SETTINGS,
  type ModeNavBadgeCtx,
} from "../modeNav";
import { DEFAULT_PINNED_MODES } from "../pinnedModes";
import { useCapability } from "../platform";
import type { PerspectiveMainMode } from "../../vault/types";

export type MobileBottomNavProps = {
  activeMode: PerspectiveMainMode | string;
  pinnedModes?: PerspectiveMainMode[];
  badges?: ModeNavBadgeCtx;
  onSelectMode: (mode: PerspectiveMainMode) => void;
  onNewNote: () => void;
  onQuickCapture?: () => void;
};

export function MobileBottomNav({
  activeMode,
  pinnedModes = DEFAULT_PINNED_MODES,
  badges = {},
  onSelectMode,
  onNewNote,
  onQuickCapture,
}: MobileBottomNavProps) {
  const { t } = useTranslation();
  const moreId = useId();
  const [moreOpen, setMoreOpen] = useState(false);
  const shareTarget = useCapability("shareTarget");
  const showQuickCapture = shareTarget && Boolean(onQuickCapture);

  const pins =
    pinnedModes.length > 0 ? pinnedModes : DEFAULT_PINNED_MODES.slice();

  const moreEntries = useMemo(() => {
    const pinned = new Set(pins);
    const rest = MODE_NAV_RAIL.filter((e) => !pinned.has(e.id));
    if (!pinned.has("settings")) rest.push(MODE_NAV_SETTINGS);
    return rest;
  }, [pins]);

  const moreActive = moreEntries.some((e) => e.id === activeMode);

  // More is a bottom sheet (#194): Back gesture and Escape close it.
  useEffect(() => {
    if (!moreOpen) return;
    const release = pushBackDismiss(() => setMoreOpen(false));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      release();
    };
  }, [moreOpen]);

  return (
    <nav className="mobile-bottom-nav" aria-label={t("mobile.nav")}>
      <button
        type="button"
        className="mobile-bottom-nav-btn"
        data-mode="new"
        title={t("vault.newNote")}
        aria-label={t("vault.newNote")}
        onClick={onNewNote}
      >
        <FilePlus size={20} strokeWidth={1.75} aria-hidden />
        <span className="mobile-bottom-nav-label" aria-hidden>
          {t("mobile.tabs.new")}
        </span>
      </button>
      {pins.map((id) => {
        const entry = MODE_NAV_BY_ID[id];
        if (!entry) return null;
        const Icon = entry.icon;
        const active = activeMode === entry.id;
        const badge = entry.badge?.(badges);
        return (
          <button
            key={entry.id}
            type="button"
            className={`mobile-bottom-nav-btn${active ? " active" : ""}`}
            data-mode={entry.id}
            title={t(entry.labelKey)}
            aria-label={t(entry.labelKey)}
            aria-current={active ? "page" : undefined}
            onClick={() => {
              setMoreOpen(false);
              onSelectMode(entry.id);
            }}
          >
            <Icon size={20} strokeWidth={1.75} aria-hidden />
            {/* Short label under the icon (#205); aria-label keeps the full name. */}
            <span className="mobile-bottom-nav-label" aria-hidden>
              {t(`mobile.tabs.${entry.id}`, { defaultValue: t(entry.labelKey) })}
            </span>
            {badge != null && badge !== "" ? (
              <span className="mobile-bottom-nav-badge">{badge}</span>
            ) : null}
          </button>
        );
      })}
      <div className="mobile-bottom-nav-more">
        <button
          type="button"
          className={`mobile-bottom-nav-btn${moreActive || moreOpen ? " active" : ""}`}
          data-mode="more"
          title={t("common.more")}
          aria-label={t("common.more")}
          aria-expanded={moreOpen}
          aria-controls={moreId}
          onClick={() => setMoreOpen((o) => !o)}
        >
          <MoreHorizontal size={20} strokeWidth={1.75} aria-hidden />
          <span className="mobile-bottom-nav-label" aria-hidden>
            {t("mobile.tabs.more")}
          </span>
        </button>
        {moreOpen
          ? createPortal(
              <div
                className="mobile-bottom-nav-backdrop"
                onClick={() => setMoreOpen(false)}
              >
                <div
                  id={moreId}
                  className="mobile-bottom-nav-sheet"
                  role="menu"
                  aria-label={t("common.more")}
                  onClick={(e) => e.stopPropagation()}
                >
                  {showQuickCapture ? (
                    <button
                      type="button"
                      role="menuitem"
                      className="mobile-bottom-nav-sheet-item"
                      onClick={() => {
                        setMoreOpen(false);
                        onQuickCapture?.();
                      }}
                    >
                      <Inbox size={18} strokeWidth={1.75} aria-hidden />
                      <span>{t("mobile.quickCapture")}</span>
                    </button>
                  ) : null}
                  {moreEntries.map((entry) => {
                    const Icon = entry.icon;
                    const active = activeMode === entry.id;
                    const badge = entry.badge?.(badges);
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        role="menuitem"
                        className={`mobile-bottom-nav-sheet-item${active ? " active" : ""}`}
                  data-mode={entry.id}
                        onClick={() => {
                          setMoreOpen(false);
                          onSelectMode(entry.id);
                        }}
                      >
                        <Icon size={18} strokeWidth={1.75} aria-hidden />
                        <span>{t(entry.labelKey)}</span>
                        {badge != null && badge !== "" ? (
                          <span className="mobile-bottom-nav-sheet-badge">
                            {badge}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>,
              document.body,
            )
          : null}
      </div>
    </nav>
  );
}
