import { useEffect, useMemo, useRef, useState } from "react";
import { listView } from "../ui/listView";
import { Spinner } from "../ui/Spinner";
import { useTranslation } from "react-i18next";
import { Modal } from "../ui/Modal";
import { useDialog } from "../ui/useDialog";
import { listNoteHistory, readNoteHistory, restoreNoteHistory } from "../vault/api";
import type { NoteHistoryEntry } from "../vault/types";
import { historyDiff } from "./diffView";

type Props = {
  notePath: string;
  /** Current note text, to show what a snapshot differs in (#113). */
  currentContent: string;
  open: boolean;
  onClose: () => void;
  onRestored: (content: string) => void;
  onError?: (message: string) => void;
  onMessage?: (message: string) => void;
};

export function HistoryModal({
  notePath,
  currentContent,
  open,
  onClose,
  onRestored,
  onError,
  onMessage,
}: Props) {
  const { t } = useTranslation();
  const { confirm, dialog } = useDialog();
  const [entries, setEntries] = useState<NoteHistoryEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  /** Snapshot texts read so far (id → text). Reading never changes disk. */
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [versusPrevious, setVersusPrevious] = useState(false);
  const diffRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!open) return;
    setSelected(null);
    setLoaded(false);
    setEntries([]);
    setTexts({});
    setVersusPrevious(false);
    void listNoteHistory(notePath)
      .then((list) => {
        setEntries(list);
        if (list[0]) setSelected(list[0].id);
      })
      .catch((e) => onError?.(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoaded(true));
  }, [open, notePath, onError]);

  const index = entries.findIndex((e) => e.id === selected);
  // Entries are newest first, so the snapshot taken before this one is next.
  const previousId = index >= 0 ? (entries[index + 1]?.id ?? null) : null;

  useEffect(() => {
    if (!open) return;
    for (const id of [selected, versusPrevious ? previousId : null]) {
      if (!id || texts[id] != null) continue;
      void readNoteHistory(notePath, id)
        .then((text) => setTexts((prev) => ({ ...prev, [id]: text })))
        .catch((e) => onError?.(e instanceof Error ? e.message : String(e)));
    }
  }, [notePath, onError, open, previousId, selected, texts, versusPrevious]);

  const snapshot = selected ? texts[selected] : undefined;
  const diff = useMemo(() => {
    if (snapshot == null) return null;
    if (versusPrevious) {
      if (!previousId) return historyDiff("", snapshot);
      const prev = texts[previousId];
      return prev == null ? null : historyDiff(prev, snapshot);
    }
    return historyDiff(snapshot, currentContent);
  }, [currentContent, previousId, snapshot, texts, versusPrevious]);

  if (!open) return null;

  const copy = (text: string) =>
    void navigator.clipboard
      .writeText(text)
      .then(() => onMessage?.(t("history.copied")))
      .catch((e) => onError?.(e instanceof Error ? e.message : String(e)));

  const move = (delta: number) => {
    if (entries.length === 0) return;
    const next = Math.min(entries.length - 1, Math.max(0, (index < 0 ? 0 : index) + delta));
    setSelected(entries[next]!.id);
    requestAnimationFrame(() =>
      listRef.current?.querySelector<HTMLElement>(`[data-idx="${next}"]`)?.focus(),
    );
  };

  return (
    <>
    <Modal open={open} onClose={onClose} labelledBy="history-modal-title" wide className="history-modal">
        <div className="insight-chart-title" id="history-modal-title">{t("history.title")}</div>
        <p className="app-dialog-message muted">{t("history.help")}</p>
        {listView(loaded, entries.length) === "loading" ? (
          <Spinner />
        ) : entries.length === 0 ? (
          <p className="muted">{t("history.empty")}</p>
        ) : (
          <div className="history-panes">
            <ul
              ref={listRef}
              className="history-list"
              role="listbox"
              aria-label={t("history.snapshots")}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  move(1);
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  move(-1);
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  diffRef.current?.focus();
                }
              }}
            >
              {entries.map((e, i) => (
                <li key={e.id} role="presentation">
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected === e.id}
                    data-idx={i}
                    tabIndex={selected === e.id || (selected == null && i === 0) ? 0 : -1}
                    className={`btn history-item${selected === e.id ? " btn-primary" : ""}`}
                    onClick={() => setSelected(e.id)}
                  >
                    <span className="mono">{new Date(e.savedAtMs).toLocaleString()}</span>
                    <span className="muted history-preview">{e.preview}</span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="history-diff-pane">
              <div className="history-diff-head">
                <label className="sync-check">
                  <input
                    type="checkbox"
                    checked={versusPrevious}
                    onChange={(e) => setVersusPrevious(e.target.checked)}
                  />
                  <span>{t("history.versusPrevious")}</span>
                </label>
                {diff ? (
                  <span className="muted mono" aria-live="polite">
                    {diff.summary.identical
                      ? t("history.identical")
                      : t("history.changeCount", { added: diff.summary.added, removed: diff.summary.removed })}
                  </span>
                ) : null}
              </div>
              <p className="muted history-legend">
                {versusPrevious ? t("history.legendPrevious") : t("history.legendCurrent")}
              </p>
              <div
                ref={diffRef}
                className="assist-diff history-diff"
                tabIndex={0}
                role="region"
                aria-label={t("history.diffLabel")}
              >
                {!diff ? (
                  <Spinner />
                ) : (
                  <pre className="assist-diff-body">
                    {diff.truncated ? (
                      <div className="muted assist-diff-truncated">{t("assist.diffTruncated")}</div>
                    ) : null}
                    {diff.rows.map((row, i) =>
                      row.kind === "gap" ? (
                        <div key={`gap-${i}`} className="history-diff-gap muted">
                          {t("history.unchangedLines", { count: row.count })}
                        </div>
                      ) : (
                        <div
                          key={`${row.type}-${i}`}
                          className={`assist-diff-line assist-diff-${row.type}`}
                          aria-label={
                            row.type === "add"
                              ? `${t("assist.diffAdd")}: ${row.text}`
                              : row.type === "del"
                                ? `${t("assist.diffDel")}: ${row.text}`
                                : undefined
                          }
                        >
                          <span className="assist-diff-marker" aria-hidden>
                            {row.type === "add" ? "+" : row.type === "del" ? "−" : " "}
                          </span>
                          <span className="assist-diff-text">{row.text || " "}</span>
                        </div>
                      ),
                    )}
                  </pre>
                )}
              </div>
            </div>
          </div>
        )}
        <div className="app-dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t("common.close")}
          </button>
          <button type="button" className="btn" disabled={snapshot == null} onClick={() => snapshot != null && copy(snapshot)}>
            {t("history.copySnapshot")}
          </button>
          <button
            type="button"
            className="btn"
            disabled={!diff || versusPrevious || !diff.onlyInOlder}
            title={t("history.copyRemovedHint")}
            onClick={() => diff && copy(diff.onlyInOlder)}
          >
            {t("history.copyRemoved")}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!selected || busy}
            onClick={() => {
              if (!selected) return;
              void (async () => {
                const ok = await confirm(t("history.restoreConfirm"), {
                  title: t("history.title"),
                  confirmLabel: t("history.restore"),
                  danger: true,
                });
                if (!ok) return;
                setBusy(true);
                try {
                  const content = await restoreNoteHistory(notePath, selected);
                  onRestored(content);
                  onClose();
                } catch (e) {
                  onError?.(e instanceof Error ? e.message : String(e));
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            {t("history.restore")}
          </button>
        </div>
    </Modal>
    {dialog}
    </>
  );
}
