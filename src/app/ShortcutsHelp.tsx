import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { ShortcutKeys } from "../ui/ShortcutKeys";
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

  const all = getAppShortcuts(t);
  const rows = all.filter((r) => !r.gesture);
  const gestures = all.filter((r) => r.gesture);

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
        className="palette-panel shortcuts-panel shortcuts-help-panel"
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
        <div className="shortcuts-table-wrap">
          <table className="shortcuts-table">
            <tbody>
              {rows.map((row, i) => (
                <tr key={`${row.keys}-${i}`}>
                  <th scope="row" className="shortcuts-table-keys">
                    <ShortcutKeys keys={row.keys} />
                  </th>
                  <td className="shortcuts-table-desc">{row.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {gestures.length > 0 && (
            <>
              <div className="insight-chart-title shortcuts-subtitle">{t("shortcuts.otherWays")}</div>
              <ul className="shortcuts-gestures">
                {gestures.map((row, i) => (
                  <li key={`g-${i}`}>{row.action}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
