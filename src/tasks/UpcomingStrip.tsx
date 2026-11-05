import { dueUrgency, formatDueLabel } from "./parse";
import type { TaskItem } from "./types";

type Props = {
  tasks: TaskItem[];
  openCount: number;
  onOpenTask: (task: TaskItem) => void;
  onOpenInbox: () => void;
};

export function UpcomingStrip({
  tasks,
  openCount,
  onOpenTask,
  onOpenInbox,
}: Props) {
  return (
    <div className="upcoming-strip">
      <div className="upcoming-header">
        <div className="upcoming-label">Upcoming</div>
        <button
          type="button"
          className="upcoming-all"
          onClick={onOpenInbox}
          title="Task inbox (⌘⇧T)"
        >
          All open…{openCount > 0 ? ` (${openCount})` : ""}
        </button>
      </div>
      {tasks.length === 0 ? (
        <div className="upcoming-empty muted">No dated open tasks</div>
      ) : (
        <div className="upcoming-list">
          {tasks.slice(0, 12).map((task) => {
            const urgency = dueUrgency(task.due, undefined, task.dueIso);
            const path = task.notePath ?? "";
            const key = `${path}:${task.lineIndex}:${task.dueIso}`;
            return (
              <button
                key={key}
                type="button"
                className="upcoming-item"
                onClick={() => path && onOpenTask(task)}
                title={path}
              >
                <span
                  className={`due-badge${urgency ? ` due-${urgency}` : ""}`}
                >
                  {task.dueIso
                    ? formatDueLabel(task.dueIso, urgency)
                    : "—"}
                </span>
                <span className="upcoming-text">
                  {task.label || "Untitled task"}
                </span>
                <span className="upcoming-note mono">{path}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
