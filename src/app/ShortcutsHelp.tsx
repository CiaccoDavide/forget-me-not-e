import { useEffect, useRef } from "react";
import { APP_SHORTCUTS } from "./shortcuts";

type Props = {
  onClose: () => void;
};

export function ShortcutsHelp({ onClose }: Props) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  return (
    <div
      className="palette-overlay"
      role="dialog"
      aria-label="Keyboard shortcuts"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="palette-panel shortcuts-panel">
        <div className="shortcuts-header">
          <div className="insight-chart-title">Keyboard shortcuts</div>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>
        <p className="muted shortcuts-hint">
          On Windows and Linux, use Ctrl instead of ⌘.
        </p>
        <ul className="shortcuts-list">
          {APP_SHORTCUTS.map((row) => (
            <li key={row.keys}>
              <kbd className="shortcut-keys mono">{row.keys}</kbd>
              <span>{row.action}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
