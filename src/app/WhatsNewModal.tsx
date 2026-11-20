import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useFocusTrap } from "../ui/useFocusTrap";
import {
  filterGroupsForPlatform,
  parseChangelogBody,
  type ChangelogSection,
} from "./changelog";
import { currentPlatform } from "./platform";

type Props = {
  version: string;
  sections: ChangelogSection[];
  onDismiss: () => void;
};

/** Render a changelog bullet with simple `**bold**` spans. */
function RichBullet({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((part, i) => {
        const m = part.match(/^\*\*([^*]+)\*\*$/);
        if (m) {
          return (
            <strong key={i} className="whats-new-em">
              {m[1]}
            </strong>
          );
        }
        return <span key={i}>{part}</span>;
      })}
    </>
  );
}

export function WhatsNewModal({ version, sections, onDismiss }: Props) {
  const { t } = useTranslation();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useFocusTrap(panelRef);
  const multi = sections.length > 1;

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
        <header className="whats-new-header">
          <p className="whats-new-kicker muted">{t("whatsNew.kicker")}</p>
          <h2 className="whats-new-title" id="whats-new-title">
            {t("whatsNew.title", { version })}
          </h2>
          <p className="whats-new-help muted">
            {multi
              ? t("whatsNew.helpMulti", { count: sections.length })
              : t("whatsNew.help")}
          </p>
        </header>

        <div className="whats-new-body">
          {sections.map((s) => {
            // Hide entries tagged for other platforms (#203).
            const groups = filterGroupsForPlatform(
              parseChangelogBody(s.body),
              currentPlatform(),
            );
            return (
              <article key={s.version} className="whats-new-release">
                {multi && (
                  <div className="whats-new-release-meta">
                    <span className="whats-new-version">{s.version}</span>
                    {s.date ? (
                      <time className="whats-new-date muted" dateTime={s.date}>
                        {s.date}
                      </time>
                    ) : null}
                  </div>
                )}
                {!multi && s.date ? (
                  <time className="whats-new-date muted" dateTime={s.date}>
                    {s.date}
                  </time>
                ) : null}
                {groups.length === 0 ? (
                  <pre className="whats-new-md">{s.body}</pre>
                ) : (
                  groups.map((g, gi) => (
                    <div key={`${s.version}-${g.title || gi}`} className="whats-new-group">
                      {g.title ? (
                        <h3 className="whats-new-group-title">{g.title}</h3>
                      ) : null}
                      <ul className="whats-new-list">
                        {g.items.map((item, ii) => (
                          <li key={ii}>
                            <RichBullet text={item} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))
                )}
              </article>
            );
          })}
        </div>

        <footer className="whats-new-footer">
          <button
            ref={closeRef}
            type="button"
            className="btn btn-primary whats-new-dismiss"
            onClick={onDismiss}
          >
            {t("whatsNew.gotIt")}
          </button>
        </footer>
      </div>
    </div>
  );
}
