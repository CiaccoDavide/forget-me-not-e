import {
  ArrowLeft,
  Calendar as CalendarIcon,
  CalendarCheck,
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Download,
  FileDown,
  NotebookPen,
  Printer,
  Upload,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { IconBtn } from "../ui/IconBtn";
import {
  eventDayKey,
  eventHasTime,
  eventHour,
  formatEventLabel,
} from "../events/parse";
import type { EventItem } from "../events/types";
import { dueHasTime, dueUrgency, formatDueLabel } from "../tasks/parse";
import {
  expandInRange,
  recurrenceLabel,
} from "../tasks/recurrence";
import type { TaskItem } from "../tasks/types";
import { readSettings, writeSettings } from "../vault/api";
import {
  agendaRangeForView,
  exportAgendaHtml,
  printAgenda,
} from "./agendaExport";
import {
  addDays,
  addMonths,
  addWeeks,
  type CalendarViewMode,
  DAY_HOUR_END,
  DAY_HOUR_START,
  dayKey,
  monthCells,
  normalizeCalendarViewMode,
  parseDayKey,
  startOfMonth,
  startOfWeek,
  weekDays,
  WEEKDAYS,
} from "./dates";
import {
  exportVaultIcs,
  importIcsToVault,
} from "./ics";
import { isoWeekKey } from "./weeklyNote";

type Props = {
  tasks: TaskItem[];
  events: EventItem[];
  onOpenTask: (task: TaskItem) => void;
  onOpenEvent: (event: EventItem) => void;
  onOpenDailyNote: (dayKey: string) => void;
  onOpenWeeklyNote?: (weekKey: string) => void;
  onClose: () => void;
  onImported?: () => void;
  onError?: (message: string) => void;
};

type CalEntry =
  | { kind: "task"; sort: string; task: TaskItem }
  | { kind: "event"; sort: string; event: EventItem };

function dueDayKey(task: TaskItem): string | null {
  if (!task.dueIso) return null;
  return task.dueIso.slice(0, 10);
}

function taskHour(task: TaskItem): number | null {
  if (!task.dueIso || !dueHasTime(task.dueIso)) return null;
  const m = task.dueIso.match(/(\d{2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1]);
}

function entryKey(entry: CalEntry): string {
  if (entry.kind === "task") {
    const t = entry.task;
    return `t:${t.notePath}:${t.lineIndex}:${t.dueIso}`;
  }
  const e = entry.event;
  return `e:${e.notePath}:${e.lineIndex}:${e.startIso}:${e.title}`;
}

const WEEKDAY_I18N: Record<string, string> = {
  Mon: "mon",
  Tue: "tue",
  Wed: "wed",
  Thu: "thu",
  Fri: "fri",
  Sat: "sat",
  Sun: "sun",
};

function TaskRow({
  task,
  onOpen,
}: {
  task: TaskItem;
  onOpen: (task: TaskItem) => void;
}) {
  const { t } = useTranslation();
  const urgency = dueUrgency(task.due, undefined, task.dueIso);
  const repeat = recurrenceLabel(task.recurrence);
  const path = task.notePath ?? "";
  return (
    <button
      type="button"
      className="calendar-task-item"
      onClick={() => path && onOpen(task)}
      disabled={!path}
    >
      <span className={`due-badge${urgency ? ` due-${urgency}` : ""}`}>
        {task.dueIso ? formatDueLabel(task.dueIso, urgency) : "—"}
        {repeat ? ` · ${repeat}` : ""}
      </span>
      <span className="calendar-task-label">
        {task.label || t("notifications.untitledTask")}
      </span>
      <span className="muted mono">{path}</span>
    </button>
  );
}

function EventRow({
  event,
  onOpen,
}: {
  event: EventItem;
  onOpen: (event: EventItem) => void;
}) {
  const { t } = useTranslation();
  const path = event.notePath ?? "";
  return (
    <button
      type="button"
      className="calendar-task-item calendar-event-item"
      onClick={() => path && onOpen(event)}
      disabled={!path}
    >
      <span className="event-badge">{formatEventLabel(event)}</span>
      <span className="calendar-task-label">
        {event.title || t("common.event")}
      </span>
      <span className="muted mono">{path}</span>
    </button>
  );
}

function EntryRow({
  entry,
  onOpenTask,
  onOpenEvent,
}: {
  entry: CalEntry;
  onOpenTask: (task: TaskItem) => void;
  onOpenEvent: (event: EventItem) => void;
}) {
  if (entry.kind === "task") {
    return <TaskRow task={entry.task} onOpen={onOpenTask} />;
  }
  return <EventRow event={entry.event} onOpen={onOpenEvent} />;
}

export function CalendarView({
  tasks,
  events,
  onOpenTask,
  onOpenEvent,
  onOpenDailyNote,
  onOpenWeeklyNote,
  onClose,
  onImported,
  onError,
}: Props) {
  const { t } = useTranslation();
  const [view, setView] = useState<CalendarViewMode>("month");
  const [settingsReady, setSettingsReady] = useState(false);
  const [icsBusy, setIcsBusy] = useState(false);
  const [agendaBusy, setAgendaBusy] = useState(false);
  const [selectedKey, setSelectedKey] = useState(() => dayKey(new Date()));
  const selectedDate = useMemo(() => parseDayKey(selectedKey), [selectedKey]);
  const [monthCursor, setMonthCursor] = useState(() =>
    startOfMonth(new Date()),
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const settings = await readSettings();
        if (!cancelled) {
          setView(normalizeCalendarViewMode(settings.calendarView));
          setSettingsReady(true);
        }
      } catch {
        if (!cancelled) setSettingsReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persistView = (next: CalendarViewMode) => {
    setView(next);
    void (async () => {
      try {
        const settings = await readSettings();
        await writeSettings({ ...settings, calendarView: next });
      } catch {
        /* keep UI mode */
      }
    })();
  };

  const weekStart = useMemo(() => startOfWeek(selectedDate), [selectedDate]);
  const week = useMemo(() => weekDays(weekStart), [weekStart]);
  const cells = useMemo(() => monthCells(monthCursor), [monthCursor]);
  const todayKey = dayKey(new Date());

  const expandRange = useMemo(() => {
    if (view === "month") {
      const first = cells[0] ?? monthCursor;
      const last = cells[cells.length - 1] ?? monthCursor;
      const start = new Date(
        first.getFullYear(),
        first.getMonth(),
        first.getDate(),
      );
      const end = new Date(
        last.getFullYear(),
        last.getMonth(),
        last.getDate(),
        23,
        59,
        59,
        999,
      );
      return { start, end };
    }
    if (view === "week") {
      const start = new Date(
        week[0].getFullYear(),
        week[0].getMonth(),
        week[0].getDate(),
      );
      const end = new Date(
        week[6].getFullYear(),
        week[6].getMonth(),
        week[6].getDate(),
        23,
        59,
        59,
        999,
      );
      return { start, end };
    }
    const start = new Date(
      selectedDate.getFullYear(),
      selectedDate.getMonth(),
      selectedDate.getDate(),
    );
    const end = new Date(
      selectedDate.getFullYear(),
      selectedDate.getMonth(),
      selectedDate.getDate(),
      23,
      59,
      59,
      999,
    );
    return { start, end };
  }, [view, cells, monthCursor, week, selectedDate]);

  const datedOpen = useMemo(() => {
    const out: TaskItem[] = [];
    for (const task of tasks) {
      if (task.checked || !task.dueIso || !task.due) continue;
      if (
        !task.recurrence &&
        task.due.getTime() < expandRange.start.getTime()
      ) {
        // Keep overdue non-recurring on their stored day (outside expand).
        out.push(task);
        continue;
      }
      out.push(...expandInRange(task, expandRange.start, expandRange.end));
    }
    return out;
  }, [tasks, expandRange]);

  const byDay = useMemo(() => {
    const map = new Map<string, CalEntry[]>();
    const push = (key: string, entry: CalEntry) => {
      const list = map.get(key) ?? [];
      list.push(entry);
      map.set(key, list);
    };
    for (const task of datedOpen) {
      const key = dueDayKey(task);
      if (!key) continue;
      push(key, { kind: "task", sort: task.dueIso ?? "", task });
    }
    for (const event of events) {
      push(eventDayKey(event), {
        kind: "event",
        sort: event.startIso,
        event,
      });
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.sort.localeCompare(b.sort));
    }
    return map;
  }, [datedOpen, events]);

  const selectedEntries = byDay.get(selectedKey) ?? [];

  const runExportIcs = async () => {
    setIcsBusy(true);
    try {
      await exportVaultIcs(365);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : String(err));
    } finally {
      setIcsBusy(false);
    }
  };

  const runImportIcs = async () => {
    setIcsBusy(true);
    try {
      const path = await importIcsToVault();
      if (path) onImported?.();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : String(err));
    } finally {
      setIcsBusy(false);
    }
  };

  const agendaRange = useMemo(
    () => agendaRangeForView(view, selectedKey),
    [view, selectedKey],
  );

  const runExportAgendaHtml = async () => {
    setAgendaBusy(true);
    try {
      await exportAgendaHtml(tasks, events, agendaRange);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : String(err));
    } finally {
      setAgendaBusy(false);
    }
  };

  const runPrintAgenda = async () => {
    setAgendaBusy(true);
    try {
      await printAgenda(tasks, events, agendaRange);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : String(err));
    } finally {
      setAgendaBusy(false);
    }
  };

  const dayAllDay = useMemo(
    () =>
      selectedEntries.filter((e) =>
        e.kind === "task"
          ? !e.task.dueIso || !dueHasTime(e.task.dueIso)
          : !eventHasTime(e.event),
      ),
    [selectedEntries],
  );
  const dayTimed = useMemo(
    () =>
      selectedEntries.filter((e) =>
        e.kind === "task"
          ? Boolean(e.task.dueIso && dueHasTime(e.task.dueIso))
          : eventHasTime(e.event),
      ),
    [selectedEntries],
  );

  const title =
    view === "month"
      ? monthCursor.toLocaleString(undefined, {
          month: "long",
          year: "numeric",
        })
      : view === "week"
        ? `${dayKey(week[0])} – ${dayKey(week[6])}`
        : selectedDate.toLocaleDateString(undefined, {
            weekday: "long",
            month: "long",
            day: "numeric",
            year: "numeric",
          });

  const goPrev = () => {
    if (view === "month") setMonthCursor((c) => addMonths(c, -1));
    else if (view === "week") setSelectedKey(dayKey(addWeeks(selectedDate, -1)));
    else setSelectedKey(dayKey(addDays(selectedDate, -1)));
  };

  const goNext = () => {
    if (view === "month") setMonthCursor((c) => addMonths(c, 1));
    else if (view === "week") setSelectedKey(dayKey(addWeeks(selectedDate, 1)));
    else setSelectedKey(dayKey(addDays(selectedDate, 1)));
  };

  const goToday = () => {
    const now = new Date();
    setSelectedKey(dayKey(now));
    setMonthCursor(startOfMonth(now));
  };

  const entryHour = (entry: CalEntry): number | null =>
    entry.kind === "task" ? taskHour(entry.task) : eventHour(entry.event);

  const countLabel = `${t("calendar.tasksCount", { count: datedOpen.length })} · ${t("calendar.eventsCount", { count: events.length })}`;

  return (
    <div className="editor-pane calendar-pane">
      <div className="editor-toolbar">
        <div className="editor-toolbar-left">
          <div className="editor-title">{t("calendar.title")}</div>
          <span className="muted" style={{ fontSize: "0.8rem" }}>
            {countLabel}
          </span>
          <div
            className="segmented calendar-view-toggle"
            role="group"
            aria-label={t("calendar.calendarView")}
          >
            {(
              [
                ["month", t("common.month"), CalendarDays],
                ["week", t("common.week"), CalendarRange],
                ["day", t("common.day"), CalendarIcon],
              ] as const
            ).map(([mode, label, Icon]) => (
              <button
                key={mode}
                type="button"
                className={`segmented-icon${view === mode ? " active" : ""}`}
                title={label}
                aria-label={label}
                aria-pressed={view === mode}
                onClick={() => persistView(mode)}
                disabled={!settingsReady && mode !== view}
              >
                <Icon aria-hidden />
              </button>
            ))}
          </div>
        </div>
        <div className="editor-toolbar-right">
          <IconBtn
            icon={Download}
            title={t("calendar.exportIcs")}
            disabled={icsBusy}
            onClick={() => void runExportIcs()}
          />
          <IconBtn
            icon={Upload}
            title={t("calendar.importIcs")}
            disabled={icsBusy}
            onClick={() => void runImportIcs()}
          />
          <IconBtn
            icon={FileDown}
            title={t("calendar.exportAgendaHtml")}
            disabled={agendaBusy}
            onClick={() => void runExportAgendaHtml()}
          />
          <IconBtn
            icon={Printer}
            title={t("calendar.printAgenda")}
            disabled={agendaBusy}
            onClick={() => void runPrintAgenda()}
          />
          <IconBtn
            icon={ChevronLeft}
            title={t("common.previous")}
            onClick={goPrev}
          />
          <IconBtn
            icon={CalendarCheck}
            title={t("common.today")}
            onClick={goToday}
          />
          <IconBtn
            icon={ChevronRight}
            title={t("common.next")}
            onClick={goNext}
          />
          <IconBtn
            icon={ArrowLeft}
            title={t("common.backToNotes")}
            onClick={onClose}
          />
        </div>
      </div>

      <div className="calendar-body">
        <div className="calendar-month-label">{title}</div>

        {view === "month" && (
          <>
            <div className="calendar-grid" role="grid" aria-label={title}>
              {WEEKDAYS.map((d) => (
                <div key={d} className="calendar-weekday muted">
                  {t(`weekdays.${WEEKDAY_I18N[d] ?? "mon"}`)}
                </div>
              ))}
              {cells.map((date, i) => {
                if (!date) {
                  return <div key={`pad-${i}`} className="calendar-cell empty" />;
                }
                const key = dayKey(date);
                const dayEntries = byDay.get(key) ?? [];
                const isSelected = key === selectedKey;
                const isToday = key === todayKey;
                return (
                  <button
                    key={key}
                    type="button"
                    className={`calendar-cell${isSelected ? " selected" : ""}${
                      isToday ? " today" : ""
                    }${dayEntries.length ? " has-tasks" : ""}`}
                    onClick={() => setSelectedKey(key)}
                    onDoubleClick={() => {
                      setSelectedKey(key);
                      persistView("day");
                    }}
                  >
                    <span className="calendar-day-num">{date.getDate()}</span>
                    {dayEntries.length > 0 && (
                      <span className="calendar-day-count mono">
                        {dayEntries.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="calendar-day-detail">
              <div className="insight-chart-title calendar-day-detail-head">
                <span>{selectedKey}</span>
                <IconBtn
                  icon={NotebookPen}
                  title={t("editor.openDaily")}
                  onClick={() => onOpenDailyNote(selectedKey)}
                />
                {onOpenWeeklyNote && (
                  <IconBtn
                    icon={CalendarRange}
                    title={t("calendar.openWeeklyNote")}
                    onClick={() =>
                      onOpenWeeklyNote(isoWeekKey(selectedDate))
                    }
                  />
                )}
                <IconBtn
                  icon={CalendarIcon}
                  title="Open day view"
                  onClick={() => persistView("day")}
                />
              </div>
              {selectedEntries.length === 0 ? (
                <div className="muted" style={{ marginTop: "0.5rem" }}>
                  No open tasks or events this day.
                </div>
              ) : (
                <ul className="calendar-task-list">
                  {selectedEntries.map((entry) => (
                    <li key={entryKey(entry)}>
                      <EntryRow
                        entry={entry}
                        onOpenTask={onOpenTask}
                        onOpenEvent={onOpenEvent}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}

        {view === "week" && (
          <div className="calendar-week" role="grid" aria-label={title}>
            {week.map((date) => {
              const key = dayKey(date);
              const dayEntries = byDay.get(key) ?? [];
              const isToday = key === todayKey;
              const isSelected = key === selectedKey;
              return (
                <div
                  key={key}
                  className={`calendar-week-col${isToday ? " today" : ""}${
                    isSelected ? " selected" : ""
                  }`}
                >
                  <button
                    type="button"
                    className="calendar-week-head"
                    onClick={() => {
                      setSelectedKey(key);
                      persistView("day");
                    }}
                  >
                    <span className="muted">
                      {WEEKDAYS[(date.getDay() + 6) % 7]}
                    </span>
                    <span className="calendar-day-num">{date.getDate()}</span>
                  </button>
                  <ul className="calendar-week-list">
                    {dayEntries.length === 0 ? (
                      <li className="muted calendar-week-empty">—</li>
                    ) : (
                      dayEntries.map((entry) => {
                        if (entry.kind === "task") {
                          const task = entry.task;
                          const path = task.notePath ?? "";
                          const time =
                            task.dueIso && dueHasTime(task.dueIso)
                              ? task.dueIso.slice(-5)
                              : "all day";
                          return (
                            <li key={entryKey(entry)}>
                              <button
                                type="button"
                                className="calendar-week-item"
                                onClick={() => path && onOpenTask(task)}
                                disabled={!path}
                              >
                                <span className="mono muted">{time}</span>
                                <span>{task.label || "Untitled"}</span>
                              </button>
                            </li>
                          );
                        }
                        const event = entry.event;
                        const path = event.notePath ?? "";
                        const time = eventHasTime(event)
                          ? event.startIso.slice(-5)
                          : "all day";
                        return (
                          <li key={entryKey(entry)}>
                            <button
                              type="button"
                              className="calendar-week-item calendar-week-event"
                              onClick={() => path && onOpenEvent(event)}
                              disabled={!path}
                            >
                              <span className="mono muted">{time}</span>
                              <span>{event.title || "Event"}</span>
                            </button>
                          </li>
                        );
                      })
                    )}
                  </ul>
                </div>
              );
            })}
          </div>
        )}

        {view === "day" && (
          <div className="calendar-day-agenda">
            <div className="insight-chart-title calendar-day-detail-head">
              <span>{selectedKey}</span>
              <IconBtn
                icon={NotebookPen}
                title="Open daily note"
                onClick={() => onOpenDailyNote(selectedKey)}
              />
            </div>
            <div className="calendar-allday">
              <div className="insight-chart-title">All day</div>
              {dayAllDay.length === 0 ? (
                <div className="muted" style={{ marginTop: "0.35rem" }}>
                  None
                </div>
              ) : (
                <ul className="calendar-task-list">
                  {dayAllDay.map((entry) => (
                    <li key={entryKey(entry)}>
                      <EntryRow
                        entry={entry}
                        onOpenTask={onOpenTask}
                        onOpenEvent={onOpenEvent}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="calendar-hours">
              {Array.from(
                { length: DAY_HOUR_END - DAY_HOUR_START },
                (_, i) => DAY_HOUR_START + i,
              ).map((hour) => {
                const label = `${String(hour).padStart(2, "0")}:00`;
                const hourEntries = dayTimed.filter(
                  (e) => entryHour(e) === hour,
                );
                return (
                  <div key={hour} className="calendar-hour-row">
                    <div className="calendar-hour-label mono muted">{label}</div>
                    <div className="calendar-hour-items">
                      {hourEntries.map((entry) => (
                        <EntryRow
                          key={entryKey(entry)}
                          entry={entry}
                          onOpenTask={onOpenTask}
                          onOpenEvent={onOpenEvent}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
              {dayTimed.some((e) => {
                const h = entryHour(e);
                return h != null && (h < DAY_HOUR_START || h >= DAY_HOUR_END);
              }) && (
                <div className="calendar-hour-row">
                  <div className="calendar-hour-label mono muted">other</div>
                  <div className="calendar-hour-items">
                    {dayTimed
                      .filter((e) => {
                        const h = entryHour(e);
                        return (
                          h != null && (h < DAY_HOUR_START || h >= DAY_HOUR_END)
                        );
                      })
                      .map((entry) => (
                        <EntryRow
                          key={entryKey(entry)}
                          entry={entry}
                          onOpenTask={onOpenTask}
                          onOpenEvent={onOpenEvent}
                        />
                      ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
