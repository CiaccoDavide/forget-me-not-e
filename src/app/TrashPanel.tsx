import { ArrowLeft, RotateCcw, Trash2 } from "lucide-react";
import { listView } from "../ui/listView";
import { Spinner } from "../ui/Spinner";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { IconBtn } from "../ui/IconBtn";
import { useDialog } from "../ui/useDialog";
import {
  emptyTrash,
  listTrash,
  purgeTrashNote,
  restoreNote,
} from "../vault/api";
import type { TrashItem } from "../vault/types";

type Props = {
  onClose: () => void;
  onRestored: (path: string) => void;
};

export function TrashPanel({ onClose, onRestored }: Props) {
  const { t } = useTranslation();
  const { confirm, dialog } = useDialog();
  const [items, setItems] = useState<TrashItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const next = await listTrash();
      setItems(next);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refresh().catch((err) =>
      setError(err instanceof Error ? err.message : String(err)),
    );
  }, [refresh]);

  const handleRestore = async (item: TrashItem) => {
    setBusy(true);
    setError(null);
    try {
      const note = await restoreNote(item.id);
      await refresh();
      if (note.path.toLowerCase().endsWith(".md")) {
        onRestored(note.path);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePurge = async (item: TrashItem) => {
    const ok = await confirm(
      t("trash.permanentlyDeleteConfirm", { name: item.name }),
      {
        title: t("vault.deleteForever"),
        danger: true,
        confirmLabel: t("vault.deleteForever"),
      },
    );
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await purgeTrashNote(item.id);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleEmpty = async () => {
    if (items.length === 0) return;
    const ok = await confirm(
      t("trash.permanentlyDeleteAllConfirm", { count: items.length }),
      {
        title: t("vault.emptyTrash"),
        danger: true,
        confirmLabel: t("vault.emptyTrash"),
      },
    );
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await emptyTrash();
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="editor-pane" aria-busy={!loaded}>
      {dialog}
      <div className="editor-toolbar">
        <div className="editor-toolbar-left">
          <div className="editor-title">{t("common.trash")}</div>
          <span className="muted" style={{ fontSize: "0.8rem" }}>
            {t("trash.itemCount", { count: items.length })}
          </span>
        </div>
        <div className="editor-toolbar-right">
          <IconBtn
            icon={Trash2}
            title={t("vault.emptyTrash")}
            danger
            disabled={busy || items.length === 0}
            onClick={() => void handleEmpty()}
          />
          <IconBtn
            icon={ArrowLeft} flipInRtl
            title={t("common.backToNotes")}
            onClick={onClose}
          />
        </div>
      </div>

      {error && <div className="sync-error" style={{ margin: "0.75rem" }}>{error}</div>}

      {listView(loaded, items.length) === "loading" ? (
        <div className="editor-empty">
          <Spinner />
        </div>
      ) : items.length === 0 ? (
        <div className="editor-empty">
          <div className="editor-empty-inner">
            <div className="muted">{t("trash.trashEmpty")}</div>
            <div className="editor-empty-hint">{t("trash.trashEmptyHint")}</div>
          </div>
        </div>
      ) : (
        <div className="trash-list">
          {items.map((item) => (
            <div key={item.id} className="trash-row">
              <div className="trash-row-main">
                <div className="trash-name">{item.name}</div>
                <div className="muted mono trash-path">{item.originalPath}</div>
              </div>
              <div className="trash-row-actions">
                <IconBtn
                  icon={RotateCcw}
                  title={t("common.restore")}
                  disabled={busy}
                  onClick={() => void handleRestore(item)}
                />
                <IconBtn
                  icon={Trash2}
                  title={t("vault.deleteForever")}
                  danger
                  disabled={busy}
                  onClick={() => void handlePurge(item)}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
