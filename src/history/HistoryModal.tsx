import { useEffect, useState } from "react";
import { listView } from "../ui/listView";
import { Spinner } from "../ui/Spinner";
import { useTranslation } from "react-i18next";
import { Modal } from "../ui/Modal";
import { useDialog } from "../ui/useDialog";
import { listNoteHistory, restoreNoteHistory } from "../vault/api";
import type { NoteHistoryEntry } from "../vault/types";

type Props = {
  notePath: string;
  open: boolean;
  onClose: () => void;
  onRestored: (content: string) => void;
  onError?: (message: string) => void;
};

export function HistoryModal({
  notePath,
  open,
  onClose,
  onRestored,
  onError,
}: Props) {
  const { t } = useTranslation();
  const { confirm, dialog } = useDialog();
  const [entries, setEntries] = useState<NoteHistoryEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSelected(null);
    setLoaded(false);
    setEntries([]);
    void listNoteHistory(notePath)
      .then(setEntries)
      .catch((e) => onError?.(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoaded(true));
  }, [open, notePath, onError]);

  if (!open) return null;

  return (
    <>
    <Modal open={open} onClose={onClose} labelledBy="history-modal-title">
        <div className="insight-chart-title" id="history-modal-title">{t("history.title")}</div>
        <p className="app-dialog-message muted">{t("history.help")}</p>
        {listView(loaded, entries.length) === "loading" ? (
          <Spinner />
        ) : entries.length === 0 ? (
          <p className="muted">{t("history.empty")}</p>
        ) : (
          <ul className="history-list">
            {entries.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  className={`btn history-item${selected === e.id ? " btn-primary" : ""}`}
                  onClick={() => setSelected(e.id)}
                >
                  <span className="mono">
                    {new Date(e.savedAtMs).toLocaleString()}
                  </span>
                  <span className="muted history-preview">{e.preview}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="app-dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t("common.close")}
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
                  const content = await restoreNoteHistory(
                    notePath,
                    selected,
                  );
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
