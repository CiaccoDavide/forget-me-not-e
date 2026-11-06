import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { EventItem } from "../events/types";
import type { VaultIndex } from "../meta/types";
import type { TaskItem } from "../tasks/types";
import type { SearchCorpus } from "./types";
import { runTmnQuery, TMN_QUERY_LIMIT } from "./tmnQuery";
import "./queryBlock.css";

type Props = {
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

  const result = useMemo(() => {
    if (!corpus || !vaultIndex) {
      return { hits: [] as const, capped: false, error: "empty" as const };
    }
    return runTmnQuery(query, {
      corpus,
      index: vaultIndex,
      tasks,
      events,
    });
  }, [corpus, events, query, tasks, vaultIndex]);

  if (!corpus || !vaultIndex) {
    return (
      <div className="tmn-query-card">
        <div className="insight-chart-title">{t("query.title")}</div>
        <p className="muted">{t("query.loading")}</p>
      </div>
    );
  }

  if (result.error === "empty") {
    return (
      <div className="tmn-query-card">
        <div className="insight-chart-title">{t("query.title")}</div>
        <p className="sync-error">{t("query.invalid")}</p>
        <p className="muted tmn-query-raw mono">{query || t("query.empty")}</p>
      </div>
    );
  }

  return (
    <div className="tmn-query-card">
      <div className="tmn-query-header">
        <div className="insight-chart-title">{t("query.title")}</div>
        <code className="muted mono tmn-query-raw">{query}</code>
      </div>
      {result.hits.length === 0 ? (
        <p className="muted">{t("query.noMatches")}</p>
      ) : (
        <ul className="tmn-query-list">
          {result.hits.map((hit) => (
            <li key={`${hit.path}:${hit.lineIndex}:${hit.snippet.slice(0, 40)}`}>
              <button
                type="button"
                className="tmn-query-hit"
                disabled={!onOpenNote}
                onClick={() =>
                  onOpenNote?.(hit.path, {
                    line: hit.lineIndex >= 0 ? hit.lineIndex : undefined,
                  })
                }
              >
                <span className="tmn-query-hit-title">
                  {hit.snippet || hit.name}
                </span>
                <span className="muted mono tmn-query-hit-path">
                  {hit.path}
                  {hit.lineIndex > 0 ? `:${hit.lineIndex + 1}` : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {result.capped && (
        <p className="muted tmn-query-capped">
          {t("query.capped", { count: TMN_QUERY_LIMIT })}
        </p>
      )}
    </div>
  );
}
