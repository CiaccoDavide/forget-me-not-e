import { ChevronDown, ChevronRight, Inbox } from "lucide-react";
import { useState } from "react";
import { IconBtn } from "../ui/IconBtn";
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

export function UpcomingStrip({
  tasks,
  openCount,
  onOpenTask,
  onOpenInbox,
}: Props) {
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
          title={expanded ? "Collapse upcoming" : "Expand upcoming"}
        >
          {expanded ? (
            <ChevronDown aria-hidden />
          ) : (
            <ChevronRight aria-hidden />
          )}
          <span className="upcoming-label">Upcoming</span>
          <span className="upcoming-count">{countLabel}</span>
        </button>
        <div className="upcoming-inbox-wrap">
          <IconBtn
            icon={Inbox}
            title={
              openCount > 0
                ? `Task inbox (${openCount}) · ⌘⇧T`
                : "Task inbox (⌘⇧T)"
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
          <div className="upcoming-empty muted">No dated open tasks</div>
        ) : (
          <div className="upcoming-list">
            {visible.map((task) => {
              const urgency = dueUrgency(task.due, undefined, task.dueIso);
              const repeat = recurrenceLabel(task.recurrence);
              const path = task.notePath ?? "";
              const key = `${path}:${task.lineIndex}:${task.dueIso}`;
              return (
                <button
                  key={key}
                  type="button"
                  className="upcoming-item"
                  onClick={() => path && onOpenTask(task)}
                  title={
                    path
                      ? `${task.label || "Untitled"} — ${path}`
                      : task.label || "Untitled"
                  }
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
                    {task.label || "Untitled task"}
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
                +{more} more in inbox
              </button>
            )}
          </div>
        ))}
    </div>
  );
}
