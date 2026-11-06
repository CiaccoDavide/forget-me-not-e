import { useTranslation } from "react-i18next";
import type { UnlinkedHit } from "../meta/unlinkedMentions";

type BacklinkItem = {
  path: string;
  name: string;
};

type Props = {
  links: BacklinkItem[];
  unlinked?: UnlinkedHit[];
  onOpen: (path: string) => void;
  onWrapUnlinked?: (hit: UnlinkedHit) => void;
  minLength?: number;
  onMinLengthChange?: (n: number) => void;
};

export function BacklinksPanel({
  links,
  unlinked = [],
  onOpen,
  onWrapUnlinked,
  minLength = 3,
  onMinLengthChange,
}: Props) {
  const { t } = useTranslation();
  return (
    <aside
      className="heading-outline backlinks-panel"
      aria-label={t("editor.backlinks")}
    >
      <div className="heading-outline-title">
        {t("editor.backlinks")}
        {links.length > 0 ? ` · ${links.length}` : ""}
      </div>
      {links.length === 0 ? (
        <p className="muted heading-outline-empty">{t("editor.noBacklinks")}</p>
      ) : (
        <ul className="heading-outline-list">
          {links.map((link) => (
            <li key={link.path}>
              <button
                type="button"
                className="heading-outline-item"
                title={link.path}
                onClick={() => onOpen(link.path)}
              >
                {link.name}
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="heading-outline-title unlinked-mentions-title">
        {t("editor.unlinkedMentions")}
        {unlinked.length > 0 ? ` · ${unlinked.length}` : ""}
      </div>
      {onMinLengthChange && (
        <label className="unlinked-min-length muted">
          <span>{t("editor.unlinkedMinLength")}</span>
          <input
            type="number"
            className="field"
            min={1}
            max={40}
            value={minLength}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (!Number.isFinite(n)) return;
              onMinLengthChange(Math.min(40, Math.max(1, Math.round(n))));
            }}
          />
        </label>
      )}
      {unlinked.length === 0 ? (
        <p className="muted heading-outline-empty">{t("editor.unlinkedEmpty")}</p>
      ) : (
        <ul className="heading-outline-list unlinked-mentions-list">
          {unlinked.map((hit) => (
            <li key={`${hit.path}:${hit.lineIndex}:${hit.start}`}>
              <div className="unlinked-mention-row">
                <button
                  type="button"
                  className="heading-outline-item"
                  title={hit.path}
                  onClick={() => onOpen(hit.path)}
                >
                  <span className="unlinked-mention-name">{hit.name}</span>
                  <span className="unlinked-mention-snip muted">
                    {hit.snippet}
                  </span>
                </button>
                {onWrapUnlinked && (
                  <button
                    type="button"
                    className="btn btn-ghost unlinked-wrap-btn"
                    onClick={() => onWrapUnlinked(hit)}
                  >
                    {t("editor.unlinkedWrap")}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
