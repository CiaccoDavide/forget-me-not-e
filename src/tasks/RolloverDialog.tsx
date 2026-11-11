import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "../ui/Modal";
import type { RolloverCandidate } from "./rollover";

type Props = {
  open: boolean;
  candidates: RolloverCandidate[];
  onCancel: () => void;
  onConfirm: (selected: RolloverCandidate[]) => void;
};

export function RolloverDialog({
  open,
  candidates,
  onCancel,
  onConfirm,
}: Props) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!open) return;
    setSelected(new Set(candidates.map((c) => c.id)));
  }, [open, candidates]);

  const selectedList = useMemo(
    () => candidates.filter((c) => selected.has(c.id)),
    [candidates, selected],
  );

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allOn = selected.size === candidates.length && candidates.length > 0;

  return (
    <Modal
      open={open}
      onClose={onCancel}
      labelledBy="rollover-dialog-title"
      wide
    >
      <div className="app-dialog-body">
        <h2 id="rollover-dialog-title" className="tmn-section-title">
          {t("rollover.title")}
        </h2>
        <p className="muted">{t("rollover.help", { count: candidates.length })}</p>
        <div className="tmn-form-row tmn-row-gap-3 tmn-mb-3">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() =>
              setSelected(
                allOn ? new Set() : new Set(candidates.map((c) => c.id)),
              )
            }
          >
            {allOn ? t("rollover.selectNone") : t("rollover.selectAll")}
          </button>
        </div>
        <ul className="rollover-candidate-list tmn-scroll-list">
          {candidates.map((c) => (
            <li key={c.id} className="tmn-mb-2">
              <label className="tmn-check">
                <input
                  type="checkbox"
                  checked={selected.has(c.id)}
                  onChange={() => toggle(c.id)}
                />
                <span>
                  {c.label}
                  <span className="muted"> · {c.sourceDay}</span>
                  {c.lines.length > 1 ? (
                    <span className="muted">
                      {" "}
                      · {t("rollover.withSubtasks", { count: c.lines.length - 1 })}
                    </span>
                  ) : null}
                </span>
              </label>
            </li>
          ))}
        </ul>
        <div className="tmn-form-row tmn-row-gap-3 tmn-mt-xl">
          <button type="button" className="btn" onClick={onCancel}>
            {t("common.cancel")}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!selectedList.length}
            onClick={() => onConfirm(selectedList)}
          >
            {t("rollover.carrySelected", { count: selectedList.length })}
          </button>
        </div>
      </div>
    </Modal>
  );
}
