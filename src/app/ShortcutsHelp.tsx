import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useFocusTrap } from "../ui/useFocusTrap";
import { getAppShortcuts } from "./shortcuts";

type Props = {
  onClose: () => void;
};

export function ShortcutsHelp({ onClose }: Props) {
  const { t } = useTranslation();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const panelRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  useFocusTrap(panelRef);

  useEffect(() => {
    closeBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const rows = getAppShortcuts(t);

  return (
    <div
      className="palette-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="palette-panel shortcuts-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-help-title"
        tabIndex={-1}
      >
        <div className="shortcuts-header">
          <div className="insight-chart-title" id="shortcuts-help-title">
            {t("shortcuts.helpTitle")}
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="btn btn-ghost"
            onClick={onClose}
          >
            {t("common.close")}
          </button>
        </div>
        <p className="muted shortcuts-hint">{t("shortcuts.ctrlHint")}</p>
        <ul className="shortcuts-list">
          {rows.map((row, i) => (
            <li key={`${row.keys}-${i}`}>
              <kbd className="shortcut-keys mono">{row.keys}</kbd>
              <span>{row.action}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
