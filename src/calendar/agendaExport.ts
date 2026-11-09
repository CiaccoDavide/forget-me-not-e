import { invoke } from "@tauri-apps/api/core";
import { pickSavePath } from "../app/pickFile";
import { eventDayKey, eventHasTime } from "../events/parse";
import type { EventItem } from "../events/types";
import { t } from "../i18n";
import { dueHasTime } from "../tasks/parse";
import { expandInRange } from "../tasks/recurrence";
import type { TaskItem } from "../tasks/types";
import {
  addDays,
  dayKey,
  startOfWeek,
  weekDays,
} from "./dates";

export type AgendaRangeKind = "day" | "week";

export type AgendaRange = {
  kind: AgendaRangeKind;
  /** Inclusive start day key YYYY-MM-DD */
  startKey: string;
  /** Inclusive end day key YYYY-MM-DD */
  endKey: string;
  title: string;
};

/** Day view → that day; week/month → ISO week containing anchor. */
export function agendaRangeForView(
  view: "month" | "week" | "day",
  selectedKey: string,
): AgendaRange {
  const selected = selectedKey;
  if (view === "day") {
    return {
      kind: "day",
      startKey: selected,
      endKey: selected,
      title: `Agenda · ${selected}`,
    };
  }
  const [y, m, d] = selected.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const week = weekDays(startOfWeek(date));
  const startKey = dayKey(week[0]);
  const endKey = dayKey(week[6]);
  return {
    kind: "week",
    startKey,
    endKey,
    title: `Agenda · ${startKey} → ${endKey}`,
  };
}

type AgendaLine = {
  sort: string;
  timeLabel: string;
  kindLabel: string;
  text: string;
  path: string;
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function collectByDay(
  tasks: TaskItem[],
  events: EventItem[],
  range: AgendaRange,
): Map<string, AgendaLine[]> {
  const start = (() => {
    const [y, m, d] = range.startKey.split("-").map(Number);
    return new Date(y, m - 1, d);
  })();
  const end = (() => {
    const [y, m, d] = range.endKey.split("-").map(Number);
    return new Date(y, m - 1, d, 23, 59, 59, 999);
  })();

  const map = new Map<string, AgendaLine[]>();
  const push = (key: string, line: AgendaLine) => {
    const list = map.get(key) ?? [];
    list.push(line);
    map.set(key, list);
  };

  for (const task of tasks) {
    if (task.checked || !task.dueIso || !task.due) continue;
    const expanded = expandInRange(task, start, end);
    for (const occ of expanded) {
      const key = occ.dueIso!.slice(0, 10);
      const timed = dueHasTime(occ.dueIso!);
      const timePart = timed
        ? (occ.dueIso!.match(/(\d{2}:\d{2})$/)?.[1] ?? occ.dueIso!)
        : "All day";
      push(key, {
        sort: occ.dueIso ?? "",
        timeLabel: timePart,
        kindLabel: "Task",
        text: occ.label || "Untitled task",
        path: occ.notePath ?? "",
      });
    }
  }

  for (const event of events) {
    const key = eventDayKey(event);
    if (key < range.startKey || key > range.endKey) continue;
    const timePart = eventHasTime(event)
      ? event.endTime
        ? `${event.startIso.match(/(\d{2}:\d{2})$/)?.[1] ?? ""}–${event.endTime}`
        : (event.startIso.match(/(\d{2}:\d{2})$/)?.[1] ?? event.startIso)
      : "All day";
    push(key, {
      sort: event.startIso,
      timeLabel: timePart,
      kindLabel: "Event",
      text: event.title || "Untitled event",
      path: event.notePath ?? "",
    });
  }

  for (const list of map.values()) {
    list.sort((a, b) => a.sort.localeCompare(b.sort));
  }
  return map;
}

export function buildAgendaHtml(
  tasks: TaskItem[],
  events: EventItem[],
  range: AgendaRange,
): string {
  const byDay = collectByDay(tasks, events, range);
  const days: string[] = [];
  let cursor = range.startKey;
  while (cursor <= range.endKey) {
    days.push(cursor);
    const [y, m, d] = cursor.split("-").map(Number);
    cursor = dayKey(addDays(new Date(y, m - 1, d), 1));
  }

  const sections = days
    .map((key) => {
      const lines = byDay.get(key) ?? [];
      const rows =
        lines.length === 0
          ? `<p class="empty">No items</p>`
          : `<ul>${lines
              .map(
                (line) =>
                  `<li><span class="time">${escapeHtml(line.timeLabel)}</span> <span class="kind">${escapeHtml(line.kindLabel)}</span> <span class="text">${escapeHtml(line.text)}</span>${line.path ? ` <span class="path">${escapeHtml(line.path)}</span>` : ""}</li>`,
              )
              .join("")}</ul>`;
      return `<section><h2>${escapeHtml(key)}</h2>${rows}</section>`;
    })
    .join("\n");

  const safeTitle = escapeHtml(range.title);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${safeTitle}</title>
<style>
  :root { color-scheme: light dark; }
  body {
    margin: 0 auto;
    max-width: 44rem;
    padding: 2rem 1.25rem 3rem;
    font-family: "Segoe UI", system-ui, sans-serif;
    line-height: 1.55;
    color: #1a1f2a;
    background: #fff;
  }
  @media (prefers-color-scheme: dark) {
    body { color: #e8edf5; background: #0c0e12; }
  }
  h1 { font-size: 1.35rem; margin: 0 0 1.25rem; }
  h2 { font-size: 1.05rem; margin: 1.4rem 0 0.55rem; border-bottom: 1px solid #ccc4; padding-bottom: 0.25rem; }
  ul { list-style: none; padding: 0; margin: 0; }
  li { padding: 0.35rem 0; display: grid; grid-template-columns: 7.5rem 3.5rem 1fr; gap: 0.45rem; align-items: baseline; }
  .time { font-variant-numeric: tabular-nums; opacity: 0.85; font-size: 0.9rem; }
  .kind { font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.04em; opacity: 0.65; }
  .path { grid-column: 2 / -1; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.75rem; opacity: 0.55; }
  .empty { opacity: 0.55; font-size: 0.9rem; }
  @media print {
    body { max-width: none; padding: 0.5in; }
  }
</style>
</head>
<body>
<h1>${safeTitle}</h1>
${sections}
</body>
</html>`;
}

export async function exportAgendaHtml(
  tasks: TaskItem[],
  events: EventItem[],
  range: AgendaRange,
): Promise<string | null> {
  const dest = await pickSavePath({
    title: t("calendar.exportAgendaHtml"),
    defaultPath: `agenda-${range.startKey}.html`,
    filters: [{ name: "HTML", extensions: ["html"] }],
  });
  if (!dest) return null;
  const html = buildAgendaHtml(tasks, events, range);
  await invoke("write_text_file", { path: dest, contents: html });
  return dest;
}

export async function printAgenda(
  tasks: TaskItem[],
  events: EventItem[],
  range: AgendaRange,
): Promise<void> {
  const html = buildAgendaHtml(tasks, events, range);
  const blob = new Blob([html], { type: "text/html" });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, "_blank", "noopener,noreferrer");
  if (!win) {
    URL.revokeObjectURL(url);
    throw new Error(t("editor.popupBlocked"));
  }
  const cleanup = () => URL.revokeObjectURL(url);
  win.addEventListener("afterprint", () => {
    cleanup();
    win.close();
  });
  win.addEventListener("load", () => {
    try {
      win.focus();
      win.print();
    } catch {
      cleanup();
    }
  });
  window.setTimeout(cleanup, 120_000);
}
