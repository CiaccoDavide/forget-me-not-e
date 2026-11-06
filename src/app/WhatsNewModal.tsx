import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useFocusTrap } from "../ui/useFocusTrap";
import type { ChangelogSection } from "./changelog";

type Props = {
  version: string;
  sections: ChangelogSection[];
  onDismiss: () => void;
};

export function WhatsNewModal({ version, sections, onDismiss }: Props) {
  const { t } = useTranslation();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useFocusTrap(panelRef);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onDismiss();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onDismiss]);

  return (
    <div
      className="palette-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onDismiss();
      }}
    >
      <div
        ref={panelRef}
        className="palette-panel palette-panel-wide whats-new-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="whats-new-title"
        tabIndex={-1}
      >
        <div className="shortcuts-header">
          <div className="insight-chart-title" id="whats-new-title">
            {t("whatsNew.title", { version })}
          </div>
          <button
            ref={closeRef}
            type="button"
            className="btn btn-primary"
            onClick={onDismiss}
          >
            {t("whatsNew.gotIt")}
          </button>
        </div>
        <p className="muted" style={{ margin: "0 0.85rem 0.55rem" }}>
          {t("whatsNew.help")}
        </p>
        <div className="whats-new-body">
          {sections.map((s) => (
            <section key={s.version} className="whats-new-section">
              <div className="insight-chart-title">
                {s.version}
                {s.date ? (
                  <span className="muted" style={{ marginLeft: "0.45rem" }}>
                    {s.date}
                  </span>
                ) : null}
              </div>
              <pre className="whats-new-md">{s.body}</pre>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
