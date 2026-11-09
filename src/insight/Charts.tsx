import { t } from "../i18n";
import { dueUrgency } from "../tasks/parse";
import type { TaskItem } from "../tasks/types";
import type { CategoryStat, TagStat } from "../meta/types";

type BarRow = { label: string; count: number; tone?: string };

function BarChart({
  title,
  rows,
  onSelect,
}: {
  title: string;
  rows: BarRow[];
  onSelect?: (label: string) => void;
}) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="insight-chart">
      <div className="insight-chart-title">{title}</div>
      {rows.length === 0 ? (
        <div className="muted" style={{ fontSize: "0.8rem" }}>
          {t("insight.noneYet")}
        </div>
      ) : (
        <div className="insight-bars">
          {rows.map((row) => (
            <button
              key={row.label}
              type="button"
              className="insight-bar-row"
              onClick={() => onSelect?.(row.label)}
            >
              <span className="insight-bar-label" title={row.label}>
                {row.label}
              </span>
              <span className="insight-bar-track">
                <span
                  className={`insight-bar-fill ${row.tone ?? ""}`}
                  style={{ width: `${(row.count / max) * 100}%` }}
                />
              </span>
              <span className="insight-bar-count mono">{row.count}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

type Props = {
  tags: TagStat[];
  categories: CategoryStat[];
  tasks: TaskItem[];
  onSelectTag: (tag: string) => void;
  onSelectCategory: (category: string) => void;
};

export function InsightCharts({
  tags,
  categories,
  tasks,
  onSelectTag,
  onSelectCategory,
}: Props) {
  const openDated = tasks.filter((t) => !t.checked && t.due);
  const urgencyCounts = { overdue: 0, soon: 0, later: 0 };
  for (const task of openDated) {
    const u = dueUrgency(task.due, undefined, task.dueIso);
    if (u) urgencyCounts[u] += 1;
  }

  return (
    <div className="insight-charts">
      <BarChart
        title={t("common.tags")}
        rows={tags.slice(0, 12).map((t) => ({
          label: t.label,
          count: t.count,
        }))}
        onSelect={onSelectTag}
      />
      <BarChart
        title={t("common.categories")}
        rows={categories.slice(0, 12).map((c) => ({
          label: c.label,
          count: c.count,
        }))}
        onSelect={onSelectCategory}
      />
      <BarChart
        title={t("tasks.openDue")}
        rows={[
          { label: t("common.overdue"), count: urgencyCounts.overdue, tone: "tone-overdue" },
          { label: t("common.soon"), count: urgencyCounts.soon, tone: "tone-soon" },
          { label: t("common.later"), count: urgencyCounts.later, tone: "tone-later" },
        ]}
      />
    </div>
  );
}
