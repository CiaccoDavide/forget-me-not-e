import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { EventItem } from "../events/types";
import type { VaultIndex } from "../meta/types";
import { getRecentVaults } from "../vault/api";
import { useFocusTrap } from "../ui/useFocusTrap";
import { semanticIndexQuery } from "../assist/semanticIndex";
import type { SemanticHit } from "../assist/vaultContext";
import { searchCorpus, searchUnified } from "./corpus";
import { shouldQuerySemantic, similarMeaningHits } from "./similarMeaning";
import { buildMruCorpora } from "./mruCorpus";
import type { SearchCorpus, SearchHit } from "./types";
import type { TaskItem } from "../tasks/types";

/** Search language cheat-sheet rows: literal example + i18n key (#108). */
const SYNTAX_ROWS: Array<[string, string]> = [
  ['"exact phrase"', "phrase"],
  ["-word  -#tag  -path:Archive", "negate"],
  ["#work #urgent", "tags"],
  ["path:Projects/", "path"],
  ["category:work", "category"],
  ["modified:7d  modified:>2026-01-01", "modified"],
  ["is:open  is:done  is:waiting  is:deferred", "state"],
  ["due:today  due:week  due:2026-12-31", "due"],
  ["#work OR #home", "or"],
];

type Props = {
  corpus: SearchCorpus;
  index: VaultIndex;
  tasks: TaskItem[];
  events?: EventItem[];
  currentVaultPath: string;
  initialQuery?: string;
  onSelect: (path: string, lineIndex: number, vaultPath?: string) => void;
  onClose: () => void;
  onQueryChange?: (query: string) => void;
  onSaveSearch?: (query: string) => void;
};

export function SearchPanel({
  corpus,
  index,
  tasks,
  events = [],
  currentVaultPath,
  initialQuery = "",
  onSelect,
  onClose,
  onQueryChange,
  onSaveSearch,
}: Props) {
  const { t } = useTranslation();
  const [query, setQuery] = useState(initialQuery);
  const [active, setActive] = useState(0);
  const [includeMru, setIncludeMru] = useState(false);
  const [mruBusy, setMruBusy] = useState(false);
  const [mruHits, setMruHits] = useState<SearchHit[]>([]);
  const [semanticRaw, setSemanticRaw] = useState<SemanticHit[]>([]);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useFocusTrap(panelRef);

  const localHits = useMemo(
    () => searchUnified(corpus, index, tasks, query, 80, events),
    [corpus, index, tasks, events, query],
  );

  useEffect(() => {
    if (!includeMru || !query.trim()) {
      setMruHits([]);
      return;
    }
    let cancelled = false;
    setMruBusy(true);
    void (async () => {
      try {
        const recent = await getRecentVaults();
        const corpora = await buildMruCorpora(recent, currentVaultPath);
        if (cancelled) return;
        const hits: SearchHit[] = [];
        for (const entry of corpora) {
          const found = searchCorpus(entry.corpus, query, 40);
          for (const h of found) {
            hits.push({
              ...h,
              vaultPath: entry.vaultPath,
              vaultLabel: entry.label,
              score: h.score - 5,
            });
          }
        }
        hits.sort((a, b) => b.score - a.score);
        setMruHits(hits.slice(0, 60));
      } catch {
        if (!cancelled) setMruHits([]);
      } finally {
        if (!cancelled) setMruBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [includeMru, query, currentVaultPath]);

  const hits = useMemo(() => {
    if (!includeMru || mruHits.length === 0) return localHits;
    const merged = [...localHits, ...mruHits];
    merged.sort((a, b) => b.score - a.score);
    return merged.slice(0, 100);
  }, [localHits, mruHits, includeMru]);

  // Semantic index (#184): [] when the feature is off or not built yet.
  useEffect(() => {
    if (!shouldQuerySemantic(query)) {
      setSemanticRaw([]);
      return;
    }
    let cancelled = false;
    const id = window.setTimeout(() => {
      void semanticIndexQuery(query.trim(), { limit: 20 })
        .then((r) => {
          if (!cancelled) setSemanticRaw(r);
        })
        .catch(() => {
          if (!cancelled) setSemanticRaw([]);
        });
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(id);
    };
  }, [query]);

  const similar = useMemo(
    () => (shouldQuerySemantic(query) ? similarMeaningHits(semanticRaw, hits, corpus) : []),
    [semanticRaw, hits, corpus, query],
  );
  /** Exact hits, then "Similar meaning"; arrow keys move across both. */
  const items = useMemo(() => [...hits, ...similar], [hits, similar]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    setActive(0);
  }, [query, includeMru, hits.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActive((i) => Math.min(i + 1, Math.max(0, items.length - 1)));
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActive((i) => Math.max(i - 1, 0));
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        const hit = items[active];
        if (hit) onSelect(hit.path, hit.lineIndex, hit.vaultPath);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [items, active, onSelect, onClose]);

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
          className="tmn-form-row tmn-toolbar-row">
          <p className="muted tmn-m-0 tmn-text-2xs">
            {t("search.scopesPrefix")}{" "}
            <span className="mono">#tag</span>,{" "}
            <span className="mono">is:task</span>,{" "}
            <span className="mono">is:event</span>,{" "}
            <span className="mono">due:overdue|soon|later|none</span>
          </p>
          <div className="tmn-form-row tmn-gap">
            <label className="assist-web-toggle tmn-text-xs">
              <input
                type="checkbox"
                checked={includeMru}
                onChange={(e) => setIncludeMru(e.target.checked)}
              />
              {t("search.includeRecentVaults")}
            </label>
            {onSaveSearch && query.trim() ? (
              <button
                type="button"
                className="btn btn-ghost tmn-chip-mini"
                onClick={() => onSaveSearch(query.trim())}
              >
                {t("search.saveSearch")}
              </button>
            ) : null}
          </div>
        </div>
        <details className="search-syntax">
          <summary>{t("search.syntaxTitle")}</summary>
          <dl>
            {SYNTAX_ROWS.map(([example, key]) => (
              <div key={key} className="search-syntax-row">
                <dt className="mono">{example}</dt>
                <dd>{t(`search.syntax.${key}`)}</dd>
              </div>
            ))}
          </dl>
        </details>
        {mruBusy && (
          <p className="muted tmn-toolbar-note tmn-text-2xs">
            {t("search.scanningRecent")}
          </p>
        )}
        <div className="palette-list">
          {items.map((hit, i) => (
            <Fragment key={`${hit.vaultPath ?? ""}:${hit.path}:${hit.lineIndex}:${i}`}>
            {i === hits.length && (
              <div className="palette-section-label muted" role="presentation">
                {t("search.similarMeaning")}
              </div>
            )}
            <button
              type="button"
              className={`palette-item${i === active ? " active" : ""}`}
              onMouseEnter={() => setActive(i)}
              onClick={() => onSelect(hit.path, hit.lineIndex, hit.vaultPath)}
            >
              <div className="palette-item-row">
                <span className="palette-item-name">{hit.name}</span>
                <span className="muted tmn-text-2xs">
                  {hit.vaultLabel ? `${hit.vaultLabel} · ` : ""}L
                  {hit.lineIndex + 1}
                </span>
              </div>
              <span className="palette-item-path muted mono">{hit.path}</span>
              <span className="palette-snippet">{hit.snippet}</span>
            </button>
            </Fragment>
          ))}
          {query.trim() && items.length === 0 && !mruBusy && (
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
