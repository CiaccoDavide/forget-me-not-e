import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFocusTrap } from "../ui/useFocusTrap";
import type { NoteEntry } from "../vault/types";
import { fuzzyQuickOpen } from "./corpus";

type Props = {
  notes: NoteEntry[];
  onSelect: (path: string) => void;
  onClose: () => void;
};

export function QuickOpen({ notes, onSelect, onClose }: Props) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useFocusTrap(panelRef);

  const hits = useMemo(() => fuzzyQuickOpen(notes, query), [notes, query]);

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
        if (hit) onSelect(hit.path);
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
        className="palette-panel"
        role="dialog"
        aria-modal="true"
        aria-label={t("search.quickOpen")}
        tabIndex={-1}
      >
        <input
          ref={inputRef}
          className="field palette-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("tasks.jumpToNoteEllipsis")}
          spellCheck={false}
          aria-autocomplete="list"
          aria-label={t("tasks.jumpToNote")}
        />
        <div className="palette-list">
          {hits.map((hit, i) => (
            <button
              key={hit.path}
              type="button"
              className={`palette-item${i === active ? " active" : ""}`}
              onMouseEnter={() => setActive(i)}
              onClick={() => onSelect(hit.path)}
            >
              <span className="palette-item-name">{hit.name}</span>
              <span className="palette-item-path muted mono">{hit.path}</span>
            </button>
          ))}
          {hits.length === 0 && (
            <div className="palette-empty muted">{t("search.noMatchingNotes")}</div>
          )}
        </div>
      </div>
    </div>
  );
}
