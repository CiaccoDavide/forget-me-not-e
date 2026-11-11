import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { EventItem } from "../events/types";
import type { VaultIndex } from "../meta/types";
import { requestToggleTask } from "../tasks/toggleBus";
import type { TaskItem } from "../tasks/types";
import type { SearchCorpus } from "./types";
import { columnValue, runQueryBlock, type QueryRow } from "./queryView";
import "./queryBlock.css";

type Props = {
  /** Fence body: optional `key: value` option lines, then the query (#109). */
  query: string;
  corpus: SearchCorpus | null;
  vaultIndex: VaultIndex | null;
  tasks: TaskItem[];
  events?: EventItem[];
  onOpenNote?: (path: string, opts?: { line?: number }) => void;
};

export function QueryBlock({
  query,
  corpus,
  vaultIndex,
  tasks,
  events = [],
  onOpenNote,
}: Props) {
  const { t } = useTranslation();

  const result = useMemo(
    () => (corpus && vaultIndex ? runQueryBlock(query, { corpus, index: vaultIndex, tasks, events }) : null),
    [corpus, events, query, tasks, vaultIndex],
  );

  if (!result) {
    return (
      <div className="tmn-query-card">
        <div className="insight-chart-title">{t("query.title")}</div>
        <p className="muted">{t("query.loading")}</p>
      </div>
    );
  }

  const optionErrors = result.optionErrors.map((e) => (
    <p key={`${e.key}:${e.value}`} className="sync-error tmn-query-option-error">
      {t("query.badOption", { key: e.key, value: e.value || "—" })}
    </p>
  ));

  if (result.error === "empty") {
    return (
      <div className="tmn-query-card">
        <div className="insight-chart-title">{t("query.title")}</div>
        {optionErrors}
        <p className="sync-error">{t("query.invalid")}</p>
        <p className="muted tmn-query-raw mono">{result.query || t("query.empty")}</p>
      </div>
    );
  }

  const open = (row: QueryRow) =>
    onOpenNote?.(row.hit.path, { line: row.hit.lineIndex >= 0 ? row.hit.lineIndex : undefined });
  const { view } = result.options;

  if (view === "count") {
    return (
      <div className="tmn-query-card tmn-query-count">
        {optionErrors}
        <span className="tmn-query-count-number">{result.total}</span>
        <code className="muted mono tmn-query-raw">{result.query}</code>
      </div>
    );
  }

  const hitItem = (row: QueryRow) => (
    <li key={`${row.hit.path}:${row.hit.lineIndex}:${row.hit.snippet.slice(0, 40)}`}>
      <button type="button" className="tmn-query-hit" disabled={!onOpenNote} onClick={() => open(row)}>
        <span className="tmn-query-hit-title">{row.hit.snippet || row.hit.name}</span>
        <span className="muted mono tmn-query-hit-path">
          {row.hit.path}
          {row.hit.lineIndex > 0 ? `:${row.hit.lineIndex + 1}` : ""}
        </span>
      </button>
    </li>
  );

  const taskItem = (row: QueryRow) => {
    const task = row.task!;
    return (
      <li key={`${row.hit.path}:${row.hit.lineIndex}`} className="tmn-query-task">
        <input
          type="checkbox"
          checked={task.checked}
          aria-label={row.title}
          onChange={() => requestToggleTask({ path: row.hit.path, lineIndex: task.lineIndex, line: task.line })}
        />
        <button type="button" className="tmn-query-task-open" disabled={!onOpenNote} onClick={() => open(row)}>
          <span className={task.checked ? "tmn-query-task-done" : undefined}>{row.title}</span>
          <span className="muted mono tmn-query-hit-path">
            {row.dueIso ? `${row.dueIso} · ` : ""}
            {row.hit.path}
          </span>
        </button>
      </li>
    );
  };

  const item = view === "tasks" ? taskItem : hitItem;
  const groupLabel = (label: string) =>
    label ||
    (result.options.group === "due" ? t("query.groupNoDue") : t("query.groupNoTag"));

  let body;
  if (result.rows.length === 0) {
    body = <p className="muted">{t("query.noMatches")}</p>;
  } else if (view === "table") {
    const cols = result.options.columns;
    body = (
      <div className="tmn-query-table-wrap">
        <table className="tmn-query-table">
          <thead>
            <tr>
              {cols.map((c) => (
                <th key={c} scope="col">
                  {t(`query.columns.${c}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.rows.map((row) => (
              <tr key={`${row.hit.path}:${row.hit.lineIndex}:${row.title}`}>
                {cols.map((c, i) => (
                  <td key={c} className={c === "path" || c === "modified" || c === "due" ? "mono" : undefined}>
                    {i === 0 ? (
                      <button type="button" className="tmn-query-cell-open" disabled={!onOpenNote} onClick={() => open(row)}>
                        {columnValue(row, c) || row.title}
                      </button>
                    ) : (
                      columnValue(row, c)
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  } else if (result.groups) {
    body = result.groups.map((g) => (
      <section key={g.label || "∅"} className="tmn-query-group">
        <div className="tmn-query-group-title">
          {groupLabel(g.label)} <span className="muted">({g.rows.length})</span>
        </div>
        <ul className="tmn-query-list">{g.rows.map(item)}</ul>
      </section>
    ));
  } else {
    body = <ul className="tmn-query-list">{result.rows.map(item)}</ul>;
  }

  return (
    <div className="tmn-query-card">
      <div className="tmn-query-header">
        <div className="insight-chart-title">{t("query.title")}</div>
        <code className="muted mono tmn-query-raw">{result.query}</code>
      </div>
      {optionErrors}
      {body}
      {result.capped && (
        <p className="muted tmn-query-capped">{t("query.capped", { count: result.rows.length })}</p>
      )}
    </div>
  );
}
