import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  buildPaletteCommands,
  filterPaletteCommands,
  loadRecentCommandIds,
  pushRecentCommandId,
  type PaletteActions,
  type PaletteCommand,
  type PaletteContext,
} from "../commands/registry";
import { useFocusTrap } from "../ui/useFocusTrap";
import type { NoteEntry } from "../vault/types";
import { fuzzyQuickOpen } from "./corpus";

type Props = {
  notes: NoteEntry[];
  onSelect: (path: string) => void;
  onClose: () => void;
  /** Start in command mode (⌘⇧P). */
  initialCommandMode?: boolean;
  paletteCtx?: PaletteContext;
  paletteActions?: PaletteActions | null;
};

export function QuickOpen({
  notes,
  onSelect,
  onClose,
  initialCommandMode = false,
  paletteCtx,
  paletteActions,
}: Props) {
  const { t } = useTranslation();
  const [query, setQuery] = useState(initialCommandMode ? ">" : "");
  const [active, setActive] = useState(0);
  const [recentIds] = useState(() => loadRecentCommandIds());
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useFocusTrap(panelRef);

  const commandMode = query.trimStart().startsWith(">");
  const ctx: PaletteContext = paletteCtx ?? {
    hasOpenNote: false,
    zenMode: false,
    readableMode: false,
    sidebarCollapsed: false,
  };

  const commands = useMemo(
    () => (paletteActions ? buildPaletteCommands(t, ctx) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ctx fields
    [
      t,
      paletteActions,
      ctx.hasOpenNote,
      ctx.zenMode,
      ctx.readableMode,
      ctx.sidebarCollapsed,
    ],
  );

  const commandHits = useMemo(
    () =>
      commandMode && paletteActions
        ? filterPaletteCommands(commands, query, recentIds)
        : [],
    [commandMode, paletteActions, commands, query, recentIds],
  );

  const noteHits = useMemo(
    () => (commandMode ? [] : fuzzyQuickOpen(notes, query)),
    [commandMode, notes, query],
  );

  const listLen = commandMode ? commandHits.length : noteHits.length;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    setActive(0);
  }, [query, commandMode]);

  const runCommand = (cmd: PaletteCommand) => {
    if (!paletteActions) return;
    pushRecentCommandId(cmd.id);
    void cmd.run(paletteActions);
    onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActive((i) => Math.min(i + 1, Math.max(0, listLen - 1)));
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActive((i) => Math.max(i - 1, 0));
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        if (commandMode) {
          const hit = commandHits[active];
          if (hit) runCommand(hit);
        } else {
          const hit = noteHits[active];
          if (hit) onSelect(hit.path);
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    commandMode,
    commandHits,
    noteHits,
    active,
    onSelect,
    onClose,
    listLen,
    paletteActions,
  ]);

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
        aria-label={
          commandMode ? t("palette.commandTitle") : t("search.quickOpen")
        }
        tabIndex={-1}
      >
        <input
          ref={inputRef}
          className="field palette-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={
            commandMode
              ? t("palette.commandPlaceholder")
              : t("tasks.jumpToNoteEllipsis")
          }
          spellCheck={false}
          aria-autocomplete="list"
          aria-label={
            commandMode ? t("palette.commandTitle") : t("tasks.jumpToNote")
          }
        />
        <div className="palette-list" role="listbox">
          {commandMode
            ? commandHits.map((hit, i) => (
                <button
                  key={hit.id}
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  className={`palette-item${i === active ? " active" : ""}`}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => runCommand(hit)}
                >
                  <span className="palette-item-name">{hit.title}</span>
                  <span className="palette-item-path muted">
                    {hit.groupLabel}
                    {hit.shortcutKeys ? ` · ${hit.shortcutKeys}` : ""}
                  </span>
                </button>
              ))
            : noteHits.map((hit, i) => (
                <button
                  key={hit.path}
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  className={`palette-item${i === active ? " active" : ""}`}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => onSelect(hit.path)}
                >
                  <span className="palette-item-name">{hit.name}</span>
                  <span className="palette-item-path muted mono">{hit.path}</span>
                </button>
              ))}
          {listLen === 0 && (
            <div className="palette-empty muted">
              {commandMode
                ? t("palette.noMatchingCommands")
                : t("search.noMatchingNotes")}
            </div>
          )}
        </div>
        {!commandMode ? (
          <div className="palette-hint muted">{t("palette.hintCommands")}</div>
        ) : null}
      </div>
    </div>
  );
}
