import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFocusTrap } from "../ui/useFocusTrap";
import { dueUrgency, formatDueLabel } from "./parse";
import { filterOpenTasks, type TaskDueFilter } from "./filters";
import type { TaskItem } from "./types";

type Props = {
  tasks: TaskItem[];
  onSelect: (task: TaskItem) => void;
  onClose: () => void;
  /** Visible scope banner when Inbox was opened from a folder/tag rollup. */
  scopeLabel?: string | null;
};

export function TaskInbox({ tasks, onSelect, onClose, scopeLabel }: Props) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [due, setDue] = useState<TaskDueFilter>("all");
  const [active, setActive] = useState(0);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useFocusTrap(panelRef);

  const dueFilters = useMemo(
    (): { id: TaskDueFilter; label: string }[] => [
      { id: "all", label: t("tasks.allOpen") },
      { id: "overdue", label: t("common.overdue") },
      { id: "soon", label: t("common.soon") },
      { id: "dated", label: t("tasks.dated") },
      { id: "undated", label: t("tasks.noDate") },
      { id: "waiting", label: t("tasks.waiting") },
      { id: "deferred", label: t("tasks.deferred") },
    ],
    [t],
  );

  const hits = useMemo(
    () => filterOpenTasks(tasks, { due, q: query }),
    [tasks, due, query],
  );

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    setActive(0);
  }, [query, due]);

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
        if (hit) onSelect(hit);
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
        className="palette-panel palette-panel-wide"
        role="dialog"
        aria-modal="true"
        aria-label={t("tasks.inbox")}
        tabIndex={-1}
      >
        {scopeLabel ? (
          <div className="task-inbox-scope muted" role="status">
            {scopeLabel}
          </div>
        ) : null}
        <input
          ref={inputRef}
          className="field palette-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={t("tasks.filterOpen")}
          placeholder={t("tasks.filterOpenPlaceholder")}
          spellCheck={false}
        />
        <div className="filter-chips" style={{ padding: "0 0.85rem 0.35rem" }}>
          {dueFilters.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`pill${due === f.id ? " active" : ""}`}
              onClick={() => setDue(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="palette-list">
          {hits.map((task, i) => {
            const urgency = dueUrgency(task.due, undefined, task.dueIso);
            const path = task.notePath ?? "";
            return (
              <button
                key={`${path}:${task.lineIndex}:${i}`}
                type="button"
                className={`palette-item${i === active ? " active" : ""}`}
                onMouseEnter={() => setActive(i)}
                onClick={() => onSelect(task)}
              >
                <div className="palette-item-row">
                  <span className="palette-item-name">
                    {task.label || t("notifications.untitledTask")}
                  </span>
                  {task.waitingFor && (
                    <span className="due-badge due-later">
                      {t("tasks.waitingFor", { name: task.waitingFor })}
                    </span>
                  )}
                  {task.deferIso && (
                    <span className="due-badge due-later">
                      {t("tasks.deferUntil", { iso: task.deferIso })}
                    </span>
                  )}
                  {task.dueIso && (
                    <span
                      className={`due-badge${urgency ? ` due-${urgency}` : ""}`}
                    >
                      {formatDueLabel(task.dueIso, urgency)}
                    </span>
                  )}
                </div>
                <span className="palette-item-path muted mono">{path}</span>
              </button>
            );
          })}
          {hits.length === 0 && (
            <div className="palette-empty muted">{t("tasks.noOpenTasksMatch")}</div>
          )}
        </div>
      </div>
    </div>
  );
}
