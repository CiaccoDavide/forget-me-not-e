import { Copy, Plus, Star, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { IconBtn } from "../ui/IconBtn";
import { useFormFactor } from "../app/platform";
import { formatMs } from "./format";
import type { FocusTimer } from "./types";

type Props = {
  timers: FocusTimer[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onSetPrimary: (id: string) => void;
};

function kindLabel(
  t: (k: string) => string,
  kind: FocusTimer["kind"],
): string {
  if (kind === "pomodoro") return t("focus.pomodoro");
  if (kind === "countdown") return t("focus.countdown");
  return t("focus.stopwatch");
}

export function TimerList({
  timers,
  selectedId,
  onSelect,
  onAdd,
  onDuplicate,
  onDelete,
  onSetPrimary,
}: Props) {
  const { t } = useTranslation();
  const phone = useFormFactor() === "phone";

  return (
    <aside className="focus-timer-list" aria-label={t("focus.timers")}>
      <div className="focus-timer-list-header">
        <span className="meta-label">{t("focus.timers")}</span>
        <IconBtn icon={Plus} title={t("focus.addTimer")} onClick={onAdd} />
      </div>
      <ul className="focus-timer-list-items">
        {timers.map((timer) => {
          const selected = timer.id === selectedId;
          const title =
            timer.label.trim() ||
            kindLabel(t, timer.kind);
          return (
            <li key={timer.id}>
              <button
                type="button"
                className={`focus-timer-item${selected ? " active" : ""}${timer.running ? " running" : ""}`}
                onClick={() => onSelect(timer.id)}
              >
                <span className="focus-timer-item-top">
                  <span className="focus-timer-item-title">{title}</span>
                  {timer.isPrimary && (
                    <span
                      className="focus-badge-pill"
                      title={phone ? t("focus.primaryShort") : t("focus.primary")}
                    >
                      {t("focus.primaryShort")}
                    </span>
                  )}
                  {timer.running && (
                    <span className="focus-badge-pill running">
                      {t("focus.running")}
                    </span>
                  )}
                </span>
                <span className="focus-timer-item-meta muted">
                  <span>{kindLabel(t, timer.kind)}</span>
                  <span className="mono">
                    {formatMs(timer.displayMs, {
                      showMs: timer.kind === "stopwatch",
                    })}
                  </span>
                </span>
              </button>
              <div className="focus-timer-item-actions">
                <IconBtn
                  icon={Star}
                  title={
                    phone ? t("focus.makePrimaryPhone") : t("focus.makePrimary")
                  }
                  active={timer.isPrimary}
                  onClick={() => onSetPrimary(timer.id)}
                />
                <IconBtn
                  icon={Copy}
                  title={t("common.duplicate")}
                  onClick={() => onDuplicate(timer.id)}
                />
                <IconBtn
                  icon={Trash2}
                  title={
                    timers.length <= 1
                      ? t("focus.cannotDeleteLast")
                      : t("common.delete")
                  }
                  danger
                  disabled={timers.length <= 1}
                  onClick={() => {
                    if (timers.length <= 1) return;
                    onDelete(timer.id);
                  }}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
