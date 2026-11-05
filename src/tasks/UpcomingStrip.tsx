import { dueUrgency, formatDueLabel } from "./parse";
import type { TaskItem } from "./types";

type Props = {
  tasks: TaskItem[];
  onOpenNote: (path: string) => void;
};

export function UpcomingStrip({ tasks, onOpenNote }: Props) {
  return (
    <div className="upcoming-strip">
      <div className="upcoming-label">Upcoming</div>
      {tasks.length === 0 ? (
        <div className="upcoming-empty muted">No dated open tasks</div>
      ) : (
        <div className="upcoming-list">
          {tasks.slice(0, 12).map((task) => {
            const urgency = dueUrgency(task.due);
            const path = task.notePath ?? "";
            const key = `${path}:${task.lineIndex}:${task.dueIso}`;
            return (
              <button
                key={key}
                type="button"
                className="upcoming-item"
                onClick={() => path && onOpenNote(path)}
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
