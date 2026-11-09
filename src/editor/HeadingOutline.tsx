import { t } from "../i18n";
import type { HeadingEntry } from "./parseHeadings";

type Props = {
  headings: HeadingEntry[];
  onJump: (line: number) => void;
};

export function HeadingOutline({ headings, onJump }: Props) {
  return (
    <aside className="heading-outline" aria-label={t("editor.headingOutline")}>
      <div className="heading-outline-title">{t("editor.outline")}</div>
      {headings.length === 0 ? (
        <p className="muted heading-outline-empty">{t("editor.noHeadings")}</p>
      ) : (
        <ul className="heading-outline-list">
          {headings.map((h) => (
            <li key={`${h.line}:${h.text}`}>
              <button
                type="button"
                className="heading-outline-item"
                style={{ paddingInlineStart: `${0.35 + (h.level - 1) * 0.55}rem` }}
                title={h.text}
                onClick={() => onJump(h.line)}
              >
                {h.text}
              </button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
