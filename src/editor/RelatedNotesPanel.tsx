import { useTranslation } from "react-i18next";
import type { RelatedNote } from "../meta/relatedNotes";

type Props = {
  related: RelatedNote[];
  onOpen: (path: string) => void;
};

export function RelatedNotesPanel({ related, onOpen }: Props) {
  const { t } = useTranslation();
  return (
    <aside className="heading-outline related-notes-panel" aria-label={t("notes.related")}>
      <div className="heading-outline-title">
        {t("notes.related")}
        {related.length > 0 ? ` · ${related.length}` : ""}
      </div>
      {related.length === 0 ? (
        <p className="muted heading-outline-empty">{t("notes.relatedEmpty")}</p>
      ) : (
        <ul className="heading-outline-list">
          {related.map((item) => (
            <li key={item.path}>
              <button
                type="button"
                className="heading-outline-item"
                title={item.path}
                onClick={() => onOpen(item.path)}
              >
                {item.name}
                <span className="muted related-reasons">
                  {item.reasons
                    .map((r) =>
                      r === "wiki"
                        ? t("notes.relatedWiki")
                        : r === "backlink"
                          ? t("notes.relatedBacklink")
                          : r === "similar"
                            ? t("notes.relatedSimilar")
                            : t("notes.relatedTag"),
                    )
                    .join(" · ")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
