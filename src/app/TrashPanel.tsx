import { ArrowLeft, RotateCcw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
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
  const { confirm, dialog } = useDialog();
  const [items, setItems] = useState<TrashItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const next = await listTrash();
    setItems(next);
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
      onRestored(note.path);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePurge = async (item: TrashItem) => {
    const ok = await confirm(
      `Permanently delete “${item.name}”? This cannot be undone.`,
      {
        title: "Delete forever",
        danger: true,
        confirmLabel: "Delete forever",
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
      `Permanently delete all ${items.length} note(s) in trash?`,
      {
        title: "Empty trash",
        danger: true,
        confirmLabel: "Empty trash",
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
    <div className="editor-pane">
      {dialog}
      <div className="editor-toolbar">
        <div className="editor-toolbar-left">
          <div className="editor-title">Trash</div>
          <span className="muted" style={{ fontSize: "0.8rem" }}>
            {items.length} item{items.length === 1 ? "" : "s"}
          </span>
        </div>
        <div className="editor-toolbar-right">
          <IconBtn
            icon={Trash2}
            title="Empty trash"
            danger
            disabled={busy || items.length === 0}
            onClick={() => void handleEmpty()}
          />
          <IconBtn
            icon={ArrowLeft}
            title="Back to notes"
            onClick={onClose}
          />
        </div>
      </div>

      {error && <div className="sync-error" style={{ margin: "0.75rem" }}>{error}</div>}

      {items.length === 0 ? (
        <div className="editor-empty">
          <div className="editor-empty-inner">
            <div className="muted">Trash is empty.</div>
            <div className="editor-empty-hint">
              Deleted notes land here until you restore or purge them.
            </div>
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
                  title="Restore"
                  disabled={busy}
                  onClick={() => void handleRestore(item)}
                />
                <IconBtn
                  icon={Trash2}
                  title="Delete forever"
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
