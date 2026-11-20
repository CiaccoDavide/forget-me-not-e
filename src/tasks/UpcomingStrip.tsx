import { ChevronDown, ChevronRight, Inbox } from "lucide-react";
import { memo, useState } from "react";
import { useTranslation } from "react-i18next";
import { IconBtn } from "../ui/IconBtn";
import { useFormFactor } from "../app/platform";
import { dueUrgency, formatDueLabel } from "./parse";
import { recurrenceLabel } from "./recurrence";
import type { TaskItem } from "./types";

type Props = {
  tasks: TaskItem[];
  openCount: number;
  onOpenTask: (task: TaskItem) => void;
  onOpenInbox: () => void;
};

const VISIBLE = 4;

function UpcomingStripImpl({
  tasks,
  openCount,
  onOpenTask,
  onOpenInbox,
}: Props) {
  const { t } = useTranslation();
  const phone = useFormFactor() === "phone";
  const [expanded, setExpanded] = useState(false);
  const visible = tasks.slice(0, VISIBLE);
  const more = tasks.length - visible.length;
  const countLabel = tasks.length > 0 ? String(tasks.length) : "0";

  return (
    <div className={`upcoming-strip${expanded ? " expanded" : ""}`}>
      <div className="upcoming-header">
        <button
          type="button"
          className="upcoming-toggle"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          title={
            expanded ? t("tasks.collapseUpcoming") : t("tasks.expandUpcoming")
          }
        >
          {expanded ? (
            <ChevronDown aria-hidden />
          ) : (
            <ChevronRight aria-hidden className="rtl-flip" />
          )}
          <span className="upcoming-label">{t("tasks.upcoming")}</span>
          <span className="upcoming-count">{countLabel}</span>
        </button>
        <div className="upcoming-inbox-wrap">
          <IconBtn
            icon={Inbox}
            title={
              phone
                ? // No keyboard on phones: no shortcut in the label (#199).
                  openCount > 0
                  ? `${t("tasks.inbox")} (${openCount})`
                  : t("tasks.inbox")
                : openCount > 0
                  ? t("tasks.taskInboxCount", { count: openCount })
                  : t("tasks.inboxShortcut")
            }
            onClick={onOpenInbox}
          />
          {openCount > 0 && (
            <span className="upcoming-inbox-badge" aria-hidden>
              {openCount > 99 ? "99+" : openCount}
            </span>
          )}
        </div>
      </div>
      {expanded &&
        (tasks.length === 0 ? (
          <div className="upcoming-empty muted">{t("tasks.noDatedOpenTasks")}</div>
        ) : (
          <div className="upcoming-list">
            {visible.map((task) => {
              const urgency = dueUrgency(task.due, undefined, task.dueIso);
              const repeat = recurrenceLabel(task.recurrence);
              const path = task.notePath ?? "";
              const key = `${path}:${task.lineIndex}:${task.dueIso}`;
              const label = task.label || t("common.untitled");
              return (
                <button
                  key={key}
                  type="button"
                  className="upcoming-item"
                  onClick={() => path && onOpenTask(task)}
                  title={path ? `${label} — ${path}` : label}
                >
                  <span
                    className={`due-badge${urgency ? ` due-${urgency}` : ""}`}
                  >
                    {task.dueIso
                      ? formatDueLabel(task.dueIso, urgency)
                      : "—"}
                    {repeat ? ` · ${repeat}` : ""}
                  </span>
                  <span className="upcoming-text">
                    {task.label || t("notifications.untitledTask")}
                  </span>
                </button>
              );
            })}
            {more > 0 && (
              <button
                type="button"
                className="upcoming-more muted"
                onClick={onOpenInbox}
              >
                {t("tasks.moreInInbox", { count: more })}
              </button>
            )}
          </div>
        ))}
    </div>
  );
}

/** Memoized so typing in the editor doesn't re-render the sidebar (#51). */
export const UpcomingStrip = memo(UpcomingStripImpl);
