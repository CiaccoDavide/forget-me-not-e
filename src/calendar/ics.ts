import { invoke } from "@tauri-apps/api/core";
import { pickOpenPath, pickSavePath } from "../app/pickFile";
import { parseEvents } from "../events/parse";
import type { EventItem } from "../events/types";
import { dueHasTime } from "../tasks/parse";
import { expandInRange } from "../tasks/recurrence";
import { scanVaultTasks } from "../tasks/scan";
import type { TaskItem } from "../tasks/types";
import { localVault } from "../vault/api";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

function foldLine(line: string): string {
  if (line.length <= 75) return line;
  const parts: string[] = [];
  let rest = line;
  parts.push(rest.slice(0, 75));
  rest = rest.slice(75);
  while (rest.length > 0) {
    parts.push(` ${rest.slice(0, 74)}`);
    rest = rest.slice(74);
  }
  return parts.join("\r\n");
}

function formatDateOnly(iso: string): string {
  return iso.slice(0, 10).replace(/-/g, "");
}

function formatDateTimeLocal(iso: string): string {
  const m = iso
    .trim()
    .replace("T", " ")
    .match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})/);
  if (!m) return `${formatDateOnly(iso)}T000000`;
  return `${m[1]}${m[2]}${m[3]}T${m[4]}${m[5]}00`;
}

function formatStampUtc(d = new Date()): string {
  return (
    `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}` +
    `T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`
  );
}

function uidFor(notePath: string, lineIndex: number, suffix = ""): string {
  const base = `${notePath}:${lineIndex}${suffix ? `:${suffix}` : ""}`
    .replace(/[^A-Za-z0-9:_./-]/g, "_");
  return `${base}@forgetmenote.local`;
}

function rruleFor(recurrence: TaskItem["recurrence"]): string | null {
  if (!recurrence) return null;
  const parts: string[] = [];
  if (recurrence.weekdays?.length) {
    const map: Record<string, string> = {
      mon: "MO",
      tue: "TU",
      wed: "WE",
      thu: "TH",
      fri: "FR",
      sat: "SA",
      sun: "SU",
    };
    parts.push("FREQ=WEEKLY");
    if (recurrence.interval > 1) parts.push(`INTERVAL=${recurrence.interval}`);
    parts.push(`BYDAY=${recurrence.weekdays.map((d) => map[d]).join(",")}`);
    return `RRULE:${parts.join(";")}`;
  }
  const freq =
    recurrence.unit === "day"
      ? "DAILY"
      : recurrence.unit === "week"
        ? "WEEKLY"
        : recurrence.unit === "month"
          ? "MONTHLY"
          : "YEARLY";
  parts.push(`FREQ=${freq}`);
  if (recurrence.interval > 1) parts.push(`INTERVAL=${recurrence.interval}`);
  return `RRULE:${parts.join(";")}`;
}

/** Map supported RRULEs to every: tokens (#115). */
function parseSimpleRrule(value: string): string | null {
  const upper = value.toUpperCase().replace(/\s+/g, "");
  if (!upper.includes("FREQ=")) return null;
  if (/BYMONTH=|BYMONTHDAY=|COUNT=|UNTIL=|BYSETPOS=/.test(upper)) return null;

  const freqM = upper.match(/FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)/);
  if (!freqM) return null;
  const intervalM = upper.match(/INTERVAL=(\d+)/);
  const interval = intervalM ? Number(intervalM[1]) : 1;
  if (!Number.isFinite(interval) || interval < 1 || interval > 366) return null;

  const bydayM = upper.match(/BYDAY=([A-Z,]+)/);
  if (bydayM) {
    if (freqM[1] !== "WEEKLY") return null;
    const map: Record<string, string> = {
      MO: "mon",
      TU: "tue",
      WE: "wed",
      TH: "thu",
      FR: "fri",
      SA: "sat",
      SU: "sun",
    };
    const days = bydayM[1]!
      .split(",")
      .map((d) => map[d])
      .filter(Boolean);
    if (!days.length) return null;
    if (
      interval === 1 &&
      days.join(",") === "mon,tue,wed,thu,fri"
    ) {
      return "weekday";
    }
    if (interval !== 1) return null; // every:N + named days not in shorthand
    return days.join(",");
  }

  const unit =
    freqM[1] === "DAILY"
      ? "day"
      : freqM[1] === "WEEKLY"
        ? "week"
        : freqM[1] === "MONTHLY"
          ? "month"
          : "year";
  return interval === 1 ? unit : `${interval}${unit}`;
}

function veventFromTask(task: TaskItem): string[] {
  if (!task.dueIso) return [];
  const stamp = formatStampUtc();
  const uid = uidFor(task.notePath ?? "note", task.lineIndex, task.dueIso);
  const summary = escapeIcsText(task.label || "Task");
  const lines = [
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${stamp}`,
    `SUMMARY:${summary}`,
  ];
  if (dueHasTime(task.dueIso)) {
    lines.push(`DTSTART:${formatDateTimeLocal(task.dueIso)}`);
  } else {
    lines.push(`DTSTART;VALUE=DATE:${formatDateOnly(task.dueIso)}`);
  }
  const rrule = rruleFor(task.recurrence);
  if (rrule) lines.push(rrule);
  lines.push("END:VEVENT");
  return lines;
}

function vtodoFromTask(task: TaskItem): string[] {
  if (!task.dueIso) return [];
  const stamp = formatStampUtc();
  const uid = uidFor(task.notePath ?? "note", task.lineIndex, `todo:${task.dueIso}`);
  const summary = escapeIcsText(task.label || "Task");
  const lines = [
    "BEGIN:VTODO",
    `UID:${uid}`,
    `DTSTAMP:${stamp}`,
    `SUMMARY:${summary}`,
  ];
  if (dueHasTime(task.dueIso)) {
    lines.push(`DUE:${formatDateTimeLocal(task.dueIso)}`);
  } else {
    lines.push(`DUE;VALUE=DATE:${formatDateOnly(task.dueIso)}`);
  }
  const rrule = rruleFor(task.recurrence);
  if (rrule) lines.push(rrule);
  if (task.checked) lines.push("STATUS:COMPLETED");
  else lines.push("STATUS:NEEDS-ACTION");
  lines.push("END:VTODO");
  return lines;
}

function veventFromEvent(event: EventItem): string[] {
  const stamp = formatStampUtc();
  const uid = uidFor(event.notePath ?? "note", event.lineIndex, event.startIso);
  const summary = escapeIcsText(event.title || "Event");
  const lines = [
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${stamp}`,
    `SUMMARY:${summary}`,
  ];
  if (dueHasTime(event.startIso)) {
    lines.push(`DTSTART:${formatDateTimeLocal(event.startIso)}`);
    if (event.endTime) {
      const endIso = `${event.startIso.slice(0, 10)} ${event.endTime}`;
      lines.push(`DTEND:${formatDateTimeLocal(endIso)}`);
    }
  } else {
    lines.push(`DTSTART;VALUE=DATE:${formatDateOnly(event.startIso)}`);
  }
  const rrule = rruleFor(event.recurrence);
  if (rrule) lines.push(rrule);
  lines.push("END:VEVENT");
  return lines;
}

export function buildIcsCalendar(
  tasks: TaskItem[],
  events: EventItem[],
  opts?: { asTodos?: boolean },
): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Forget me not(e)//EN",
    "CALSCALE:GREGORIAN",
  ];
  const asTodos = opts?.asTodos ?? false;
  for (const task of tasks) {
    lines.push(
      ...(asTodos ? vtodoFromTask(task) : veventFromTask(task)).map(foldLine),
    );
  }
  for (const event of events) {
    lines.push(...veventFromEvent(event).map(foldLine));
  }
  lines.push("END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}

export async function exportVaultIcs(horizonDays = 365): Promise<string | null> {
  const tasks = await scanVaultTasks();
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(start);
  end.setDate(end.getDate() + horizonDays);
  end.setHours(23, 59, 59, 999);

  // Recurring tasks export once with RRULE; non-recurring expand / include as-is.
  const exported: TaskItem[] = [];
  for (const task of tasks) {
    if (task.checked || !task.dueIso) continue;
    if (task.recurrence) {
      exported.push(task);
      continue;
    }
    if (task.due && task.due.getTime() < start.getTime()) {
      exported.push(task);
      continue;
    }
    exported.push(...expandInRange(task, start, end));
  }

  const notes = await localVault.listNotes();
  const events: EventItem[] = [];
  for (const note of notes) {
    try {
      const body = await localVault.readNote(note.path);
      events.push(...parseEvents(body, note.path));
    } catch {
      /* skip */
    }
  }
  const inRange = events.filter((e) => {
    const key = e.startIso.slice(0, 10);
    return key >= dayKeyLocal(start) && key <= dayKeyLocal(end);
  });

  const dest = await pickSavePath({
    title: "Export calendar as ICS",
    defaultPath: `forgetmenote-${dayKeyLocal(now)}.ics`,
    filters: [{ name: "iCalendar", extensions: ["ics"] }],
  });
  if (!dest) return null;
  const ics = buildIcsCalendar(exported, inRange, { asTodos: true });
  await invoke("write_text_file", { path: dest, contents: ics });
  return dest;
}

function dayKeyLocal(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

type ParsedVEvent = {
  summary: string;
  startIso: string;
  /** Mapped every: token (#115); complex RRULEs stay notes. */
  every: string | null;
  hasComplexRrule: boolean;
};

function unfoldIcs(raw: string): string[] {
  const normalized = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const physical = normalized.split("\n");
  const logical: string[] = [];
  for (const line of physical) {
    if ((line.startsWith(" ") || line.startsWith("\t")) && logical.length > 0) {
      logical[logical.length - 1] += line.slice(1);
    } else {
      logical.push(line);
    }
  }
  return logical;
}

function parseIcsDateValue(value: string, params: string): string | null {
  const v = value.trim();
  if (params.includes("VALUE=DATE") || /^\d{8}$/.test(v)) {
    if (!/^\d{8}/.test(v)) return null;
    return `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`;
  }
  const m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?Z?$/i);
  if (!m) return null;
  return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}`;
}

function unescapeIcsText(value: string): string {
  return value
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\");
}

export function parseIcsEvents(raw: string): ParsedVEvent[] {
  const lines = unfoldIcs(raw);
  const out: ParsedVEvent[] = [];
  let inEvent = false;
  let summary = "";
  let startIso: string | null = null;
  let every: string | null = null;
  let hasComplexRrule = false;

  const flush = () => {
    if (startIso) {
      out.push({
        summary: summary.trim() || "Imported event",
        startIso,
        every,
        hasComplexRrule,
      });
    }
    summary = "";
    startIso = null;
    every = null;
    hasComplexRrule = false;
  };

  for (const line of lines) {
    const upper = line.toUpperCase();
    if (upper === "BEGIN:VEVENT") {
      inEvent = true;
      summary = "";
      startIso = null;
      every = null;
      hasComplexRrule = false;
      continue;
    }
    if (upper === "END:VEVENT") {
      if (inEvent) flush();
      inEvent = false;
      continue;
    }
    if (!inEvent) continue;

    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const left = line.slice(0, colon);
    const value = line.slice(colon + 1);
    const name = left.split(";")[0].toUpperCase();
    const params = left.toUpperCase();

    if (name === "SUMMARY") summary = unescapeIcsText(value);
    else if (name === "DTSTART") {
      const parsed = parseIcsDateValue(value, params);
      if (parsed) startIso = parsed;
    } else if (name === "RRULE") {
      const mapped = parseSimpleRrule(value);
      if (mapped) every = mapped;
      else hasComplexRrule = true;
    }
  }
  return out;
}

export function icsEventsToMarkdown(events: ParsedVEvent[], importedOn: string): string {
  const lines = [
    `# Imported ${importedOn}`,
    "",
    "Imported from `.ics`. Simple FREQ / INTERVAL / BYDAY / YEARLY map to `every:*`; other RRULEs are noted.",
    "",
  ];
  let skippedRrule = 0;
  for (const event of events) {
    const title = event.summary.replace(/[)\n\r]/g, " ").trim();
    const everyPart = event.every ? ` every:${event.every}` : "";
    if (title) {
      lines.push(`- @event(${event.startIso}${everyPart} ${title})`);
    } else {
      lines.push(`- @event(${event.startIso}${everyPart})`);
    }
    if (event.hasComplexRrule) {
      skippedRrule += 1;
      lines.push(`  - note: complex RRULE ignored for “${title || "event"}”`);
    }
  }
  if (skippedRrule === 0) {
    lines.push("");
  }
  return `${lines.join("\n")}\n`;
}

export async function importIcsToVault(): Promise<string | null> {
  const source = await pickOpenPath({
    title: "Import ICS",
    multiple: false,
    filters: [{ name: "iCalendar", extensions: ["ics"] }],
  });
  if (!source || Array.isArray(source)) return null;
  const raw = await invoke<string>("read_text_file", { path: source });
  const events = parseIcsEvents(raw);
  if (events.length === 0) {
    throw new Error("No VEVENT entries found in that .ics file.");
  }
  const today = dayKeyLocal(new Date());
  let notePath = `Calendar/Imported-${today}.md`;
  const body = icsEventsToMarkdown(events, today);
  try {
    await localVault.createNote(notePath);
  } catch {
    notePath = `Calendar/Imported-${today}-${pad2(new Date().getHours())}${pad2(new Date().getMinutes())}${pad2(new Date().getSeconds())}.md`;
    await localVault.createNote(notePath);
  }
  await localVault.writeNote(notePath, body);
  return notePath;
}
