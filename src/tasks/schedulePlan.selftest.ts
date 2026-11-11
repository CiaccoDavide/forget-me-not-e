import {
  notificationIdFor,
  planAlarmNotifications,
  planDueTaskNotifications,
  planEventNotifications,
} from "./schedulePlan";
import type { EventItem } from "../events/types";
import type { TaskItem } from "./types";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function task(
  partial: Partial<TaskItem> & { dueIso: string; lineIndex: number },
): TaskItem {
  const due = new Date(partial.dueIso.replace(" ", "T"));
  return {
    taskIndex: partial.lineIndex,
    lineIndex: partial.lineIndex,
    checked: partial.checked ?? false,
    line: `- [ ] ${partial.label ?? "t"} @due(${partial.dueIso})`,
    text: `${partial.label ?? "t"} @due(${partial.dueIso})`,
    label: partial.label ?? "t",
    due,
    dueIso: partial.dueIso,
    notePath: partial.notePath ?? "a.md",
    waitingFor: partial.waitingFor ?? null,
    deferIso: null,
    defer: null,
    recurrence: null,
  };
}

{
  const a = notificationIdFor("task|a.md|1|2026-01-01");
  const b = notificationIdFor("task|a.md|1|2026-01-01");
  const c = notificationIdFor("task|b.md|1|2026-01-01");
  assert(a === b, "id stable");
  assert(a !== c, "id differs by key");
  assert(a > 0 && a <= 0x7fffffff, "id in 31-bit range");
}

{
  const now = new Date("2026-06-01T12:00:00");
  const planned = planDueTaskNotifications(
    [
      task({
        dueIso: "2026-06-01 10:00",
        lineIndex: 0,
        label: "overdue",
      }),
      task({
        dueIso: "2026-06-02 09:00",
        lineIndex: 1,
        label: "tomorrow",
      }),
      task({
        dueIso: "2026-12-01",
        lineIndex: 2,
        label: "far",
      }),
      task({
        dueIso: "2026-06-01 11:00",
        lineIndex: 3,
        checked: true,
        label: "done",
      }),
    ],
    now,
    { limit: 10, overdueDelayMs: 1000, horizonMs: 7 * 24 * 60 * 60 * 1000 },
  );
  assert(planned.length === 2, `expected 2 got ${planned.length}`);
  assert(planned[0]!.titleKey === "notifications.overdueTask", "overdue first");
  assert(
    planned[0]!.fireAt.getTime() === now.getTime() + 1000,
    "overdue delayed",
  );
  assert(planned[1]!.label === "tomorrow", "future second");
}

{
  const now = new Date("2026-06-01T12:00:00");
  const events: EventItem[] = [
    {
      lineIndex: 0,
      raw: "@event(2026-06-01 13:00 Meet)",
      startIso: "2026-06-01 13:00",
      title: "Meet",
      recurrence: null,
      notePath: "e.md",
    },
    {
      lineIndex: 1,
      raw: "@event(2026-12-01 Far)",
      startIso: "2026-12-01",
      title: "Far",
      recurrence: null,
      notePath: "e.md",
    },
  ];
  const planned = planEventNotifications(events, now, {
    horizonMs: 7 * 24 * 60 * 60 * 1000,
  });
  assert(planned.length === 1, `events expected 1 got ${planned.length}`);
  assert(planned[0]!.label === "Meet", "event label");
}

{
  const now = new Date("2026-06-01T12:00:00");
  const planned = planAlarmNotifications(
    [
      { id: "a1", at: "2026-06-01 14:00", label: "pill", fired: false },
      { id: "a2", at: "2026-06-01 10:00", label: "old", fired: true },
    ],
    now,
  );
  assert(planned.length === 1, `alarms expected 1 got ${planned.length}`);
  assert(planned[0]!.alarmId === "a1", "alarm id");
}

console.log("schedulePlan.selftest.ts: ok");
