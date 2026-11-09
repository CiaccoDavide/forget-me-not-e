import { useTranslation } from "react-i18next";
import type { TagStat } from "../meta/types";

type Props = {
  tags: TagStat[];
  onRename: (from: string) => void;
  onMerge: (from: string) => void;
  onSelect: (tag: string) => void;
};

export function TagManager({ tags, onRename, onMerge, onSelect }: Props) {
  const { t } = useTranslation();
  return (
    <div className="tag-manager">
      <div className="insight-chart-title">{t("insight.manageTags")}</div>
      {tags.length === 0 ? (
        <div className="muted" style={{ fontSize: "0.8rem" }}>
          {t("insight.noTags")}
        </div>
      ) : (
        <div className="tag-manager-list">
          {tags.map((tag) => (
            <div key={tag.key} className="tag-manager-row">
              <button
                type="button"
                className="pill"
                onClick={() => onSelect(tag.label)}
              >
                {tag.label}
                <span className="pill-count">{tag.count}</span>
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => onRename(tag.label)}
              >
                {t("common.rename")}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => onMerge(tag.label)}
              >
                {t("common.merge")}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
