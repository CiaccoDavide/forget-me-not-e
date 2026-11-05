import { useMemo, useState } from "react";
import { dueUrgency, formatDueLabel } from "../tasks/parse";
import type { TaskItem } from "../tasks/types";

type Props = {
  tasks: TaskItem[];
  onOpenTask: (task: TaskItem) => void;
  onClose: () => void;
};

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function addMonths(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

function dayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function dueDayKey(task: TaskItem): string | null {
  if (!task.dueIso) return null;
  return task.dueIso.slice(0, 10);
}

/** Monday-first month cells (null = padding). */
function monthCells(month: Date): (Date | null)[] {
  const first = startOfMonth(month);
  // getDay: 0 Sun … 6 Sat → Mon=0
  const mondayOffset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(
    first.getFullYear(),
    first.getMonth() + 1,
    0,
  ).getDate();
  const cells: (Date | null)[] = [];
  for (let i = 0; i < mondayOffset; i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) {
    cells.push(new Date(first.getFullYear(), first.getMonth(), d));
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function CalendarView({ tasks, onOpenTask, onClose }: Props) {
  const [cursor, setCursor] = useState(() => startOfMonth(new Date()));
  const [selectedKey, setSelectedKey] = useState<string | null>(() =>
    dayKey(new Date()),
  );

  const datedOpen = useMemo(
    () => tasks.filter((t) => !t.checked && t.due && t.dueIso),
    [tasks],
  );

  const byDay = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    for (const task of datedOpen) {
      const key = dueDayKey(task);
      if (!key) continue;
      const list = map.get(key) ?? [];
      list.push(task);
      map.set(key, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => (a.dueIso ?? "").localeCompare(b.dueIso ?? ""));
    }
    return map;
  }, [datedOpen]);

  const cells = useMemo(() => monthCells(cursor), [cursor]);
  const selectedTasks = selectedKey ? (byDay.get(selectedKey) ?? []) : [];
  const todayKey = dayKey(new Date());
  const title = cursor.toLocaleString(undefined, {
    month: "long",
    year: "numeric",
  });

  return (
    <div className="editor-pane calendar-pane">
      <div className="editor-toolbar">
        <div className="editor-toolbar-left">
          <div className="editor-title">Calendar</div>
          <span className="muted" style={{ fontSize: "0.8rem" }}>
            {datedOpen.length} dated open task
            {datedOpen.length === 1 ? "" : "s"}
          </span>
        </div>
        <div className="editor-toolbar-right">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setCursor((c) => addMonths(c, -1))}
            aria-label="Previous month"
          >
            ‹
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              const now = startOfMonth(new Date());
              setCursor(now);
              setSelectedKey(dayKey(new Date()));
            }}
          >
            Today
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setCursor((c) => addMonths(c, 1))}
            aria-label="Next month"
          >
            ›
          </button>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Back to notes
          </button>
        </div>
      </div>

      <div className="calendar-body">
        <div className="calendar-month-label">{title}</div>
        <div className="calendar-grid" role="grid" aria-label={title}>
          {WEEKDAYS.map((d) => (
            <div key={d} className="calendar-weekday muted">
              {d}
            </div>
          ))}
          {cells.map((date, i) => {
            if (!date) {
              return <div key={`pad-${i}`} className="calendar-cell empty" />;
            }
            const key = dayKey(date);
            const dayTasks = byDay.get(key) ?? [];
            const isSelected = key === selectedKey;
            const isToday = key === todayKey;
            return (
              <button
                key={key}
                type="button"
                className={`calendar-cell${isSelected ? " selected" : ""}${
                  isToday ? " today" : ""
                }${dayTasks.length ? " has-tasks" : ""}`}
                onClick={() => setSelectedKey(key)}
              >
                <span className="calendar-day-num">{date.getDate()}</span>
                {dayTasks.length > 0 && (
                  <span className="calendar-day-count mono">
                    {dayTasks.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="calendar-day-detail">
          <div className="insight-chart-title">
            {selectedKey ?? "Select a day"}
          </div>
          {selectedTasks.length === 0 ? (
            <div className="muted" style={{ marginTop: "0.5rem" }}>
              No open tasks due this day.
            </div>
          ) : (
            <ul className="calendar-task-list">
              {selectedTasks.map((task) => {
                const urgency = dueUrgency(task.due, undefined, task.dueIso);
                const path = task.notePath ?? "";
                return (
                  <li key={`${path}:${task.lineIndex}:${task.dueIso}`}>
                    <button
                      type="button"
                      className="calendar-task-item"
                      onClick={() => path && onOpenTask(task)}
                      disabled={!path}
                    >
                      <span
                        className={`due-badge${urgency ? ` due-${urgency}` : ""}`}
                      >
                        {task.dueIso
                          ? formatDueLabel(task.dueIso, urgency)
                          : "—"}
                      </span>
                      <span className="calendar-task-label">
                        {task.label || "Untitled task"}
                      </span>
                      <span className="muted mono">{path}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
