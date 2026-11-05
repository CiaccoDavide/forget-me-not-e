import { useEffect, useMemo, useRef, useState } from "react";
import { searchCorpus } from "./corpus";
import type { SearchCorpus } from "./types";

type Props = {
  corpus: SearchCorpus;
  onSelect: (path: string, lineIndex: number) => void;
  onClose: () => void;
};

export function SearchPanel({ corpus, onSelect, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const hits = useMemo(() => searchCorpus(corpus, query), [corpus, query]);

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
      role="dialog"
      aria-label="Search vault"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="palette-panel palette-panel-wide">
        <input
          ref={inputRef}
          className="field palette-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search in notes…"
          spellCheck={false}
        />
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
            <div className="palette-empty muted">No matches</div>
          )}
          {!query.trim() && (
            <div className="palette-empty muted">Type to search note bodies</div>
          )}
        </div>
      </div>
    </div>
  );
}
