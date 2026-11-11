/**
 * Pick a vault-relative folder for Move to… (#141).
 */
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "./Modal";

type Props = {
  open: boolean;
  folders: string[];
  /** Current folder of the note(s), vault-relative ("" = root). */
  current?: string;
  onPick: (folder: string | null) => void;
  onClose: () => void;
};

export function FolderPickDialog({
  open,
  folders,
  current = "",
  onPick,
  onClose,
}: Props) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState("");

  const sorted = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const list = [...folders].sort((a, b) =>
      a.toLowerCase().localeCompare(b.toLowerCase()),
    );
    if (!q) return list;
    return list.filter((f) => f.toLowerCase().includes(q));
  }, [folders, filter]);

  if (!open) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      label={t("notes.moveToTitle")}
      className="folder-pick-dialog"
    >
      <div className="folder-pick-header">
        <h2 className="folder-pick-title">{t("notes.moveToTitle")}</h2>
        <input
          type="search"
          className="field"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={t("common.filter")}
          aria-label={t("common.filter")}
          autoFocus
        />
      </div>
      <div className="folder-pick-list" role="listbox">
        <button
          type="button"
          role="option"
          className={`folder-pick-item${current === "" ? " current" : ""}`}
          aria-selected={current === ""}
          onClick={() => {
            onPick(null);
            onClose();
          }}
        >
          {t("notes.moveToRoot")}
        </button>
        {sorted.map((folder) => (
          <button
            key={folder}
            type="button"
            role="option"
            className={`folder-pick-item${current === folder ? " current" : ""}`}
            aria-selected={current === folder}
            onClick={() => {
              onPick(folder);
              onClose();
            }}
          >
            {folder}
          </button>
        ))}
        {sorted.length === 0 && filter.trim() ? (
          <p className="folder-pick-empty muted">{t("notes.moveToNoMatch")}</p>
        ) : null}
      </div>
      <div className="folder-pick-footer">
        <button type="button" className="btn" onClick={onClose}>
          {t("common.cancel")}
        </button>
      </div>
    </Modal>
  );
}
