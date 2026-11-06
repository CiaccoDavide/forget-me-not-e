import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { EventItem } from "../events/types";
import type { VaultIndex } from "../meta/types";
import type { TaskItem } from "../tasks/types";
import { useFocusTrap } from "../ui/useFocusTrap";
import { searchUnified } from "./corpus";
import type { SearchCorpus } from "./types";

type Props = {
  corpus: SearchCorpus;
  index: VaultIndex;
  tasks: TaskItem[];
  events?: EventItem[];
  initialQuery?: string;
  onSelect: (path: string, lineIndex: number) => void;
  onClose: () => void;
  onQueryChange?: (query: string) => void;
  onSaveSearch?: (query: string) => void;
};

export function SearchPanel({
  corpus,
  index,
  tasks,
  events = [],
  initialQuery = "",
  onSelect,
  onClose,
  onQueryChange,
  onSaveSearch,
}: Props) {
  const { t } = useTranslation();
  const [query, setQuery] = useState(initialQuery);
  const [active, setActive] = useState(0);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useFocusTrap(panelRef);

  const hits = useMemo(
    () => searchUnified(corpus, index, tasks, query, 80, events),
    [corpus, index, tasks, events, query],
  );

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActive((i) => Math.min(i + 1, Math.max(0, hits.length - 1)));
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActive((i) => Math.max(i - 1, 0));
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        const hit = hits[active];
        if (hit) onSelect(hit.path, hit.lineIndex);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [hits, active, onSelect, onClose]);

  return (
    <div
      className="palette-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="palette-panel palette-panel-wide"
        role="dialog"
        aria-modal="true"
        aria-label={t("search.searchVault")}
        tabIndex={-1}
      >
        <input
          ref={inputRef}
          className="field palette-input"
          value={query}
          onChange={(e) => {
            const next = e.target.value;
            setQuery(next);
            onQueryChange?.(next);
          }}
          aria-label={t("search.searchNotes")}
          placeholder={t("search.placeholder")}
          spellCheck={false}
        />
        <div
          className="sync-row"
          style={{ margin: "0 0.85rem 0.35rem", justifyContent: "space-between" }}
        >
          <p className="muted" style={{ margin: 0, fontSize: "0.72rem" }}>
            {t("search.scopesPrefix")}{" "}
            <span className="mono">#tag</span>,{" "}
            <span className="mono">is:task</span>,{" "}
            <span className="mono">is:event</span>,{" "}
            <span className="mono">due:overdue|soon|later|none</span>
          </p>
          {onSaveSearch && query.trim() ? (
            <button
              type="button"
              className="btn btn-ghost"
              style={{ fontSize: "0.75rem", padding: "0.15rem 0.45rem" }}
              onClick={() => onSaveSearch(query.trim())}
            >
              {t("search.saveSearch")}
            </button>
          ) : null}
        </div>
        <div className="palette-list">
          {hits.map((hit, i) => (
            <button
              key={`${hit.path}:${hit.lineIndex}:${i}`}
              type="button"
              className={`palette-item${i === active ? " active" : ""}`}
              onMouseEnter={() => setActive(i)}
              onClick={() => onSelect(hit.path, hit.lineIndex)}
            >
              <div className="palette-item-row">
                <span className="palette-item-name">{hit.name}</span>
                <span className="muted" style={{ fontSize: "0.72rem" }}>
                  L{hit.lineIndex + 1}
                </span>
              </div>
              <span className="palette-item-path muted mono">{hit.path}</span>
              <span className="palette-snippet">{hit.snippet}</span>
            </button>
          ))}
          {query.trim() && hits.length === 0 && (
            <div className="palette-empty muted">{t("search.noMatches")}</div>
          )}
          {!query.trim() && (
            <div className="palette-empty muted">{t("search.searchEmptyHint")}</div>
          )}
        </div>
      </div>
    </div>
  );
}
