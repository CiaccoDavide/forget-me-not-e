import { dailyNotePath } from "../calendar/dailyNote";
import type { EventItem } from "../events/types";
import { dueUrgency } from "../tasks/parse";
import type { TaskItem } from "../tasks/types";
import {
  BRIEF_SECTION_IDS,
  type BriefSectionId,
} from "./briefSections";

export type BriefTaskRow = {
  text: string;
  notePath: string;
  lineIndex: number;
  dueIso?: string | null;
};

export type BriefEventRow = {
  title: string;
  startIso: string;
  notePath: string;
  lineIndex: number;
};

export type MorningBriefModel = {
  dayKey: string;
  overdue: BriefTaskRow[];
  todayEvents: BriefEventRow[];
  pins: string[];
  todayDaily: string;
  yesterdayDaily: string;
};

function shiftDayKey(key: string, deltaDays: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(y!, (m ?? 1) - 1, d ?? 1);
  dt.setDate(dt.getDate() + deltaDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function buildMorningBrief(opts: {
  dayKey: string;
  tasks: TaskItem[];
  events: EventItem[];
  pinnedNotes: string[];
}): MorningBriefModel {
  const { dayKey, tasks, events, pinnedNotes } = opts;
  const overdue: BriefTaskRow[] = [];
  for (const task of tasks) {
    if (task.checked) continue;
    if (!task.notePath) continue;
    if (dueUrgency(task.due, undefined, task.dueIso) !== "overdue") continue;
    overdue.push({
      text: task.label || task.text || "Task",
      notePath: task.notePath,
      lineIndex: task.lineIndex,
      dueIso: task.dueIso,
    });
  }
  overdue.sort((a, b) => (a.dueIso ?? "").localeCompare(b.dueIso ?? ""));

  const todayEvents: BriefEventRow[] = [];
  for (const ev of events) {
    if (!ev.notePath) continue;
    if (!ev.startIso.startsWith(dayKey)) continue;
    todayEvents.push({
      title: ev.title?.trim() || ev.raw,
      startIso: ev.startIso,
      notePath: ev.notePath,
      lineIndex: ev.lineIndex,
    });
  }
  todayEvents.sort((a, b) => a.startIso.localeCompare(b.startIso));

  return {
    dayKey,
    overdue,
    todayEvents,
    pins: pinnedNotes.filter((p) => p.trim()),
    todayDaily: dailyNotePath(dayKey),
    yesterdayDaily: dailyNotePath(shiftDayKey(dayKey, -1)),
  };
}

/** Plain markdown for Read aloud on the Morning brief (#87 / #126). */
export function briefToSpeakableMarkdown(
  model: MorningBriefModel,
  labels: {
    title: string;
    overdue: string;
    todayEvents: string;
    pins: string;
    empty: string;
    onThisDay?: string;
    rediscover?: string;
    weather?: string;
    headlines?: string;
    dailies?: string;
    priorities?: string;
  },
  /** Fun fact of the day, when shown on the brief (#130). */
  funFact?: { heading: string; text: string } | null,
  /** Resurface sections (#120); omitted from speech when empty. */
  resurface?: {
    onThisDay: Array<{ label: string; reason: string }>;
    rediscover: Array<{ label: string }>;
  } | null,
  /** Visible section order (#126); default = legacy fixed order. */
  sectionOrder?: readonly BriefSectionId[] | null,
  extras?: {
    weatherLine?: string | null;
    headlineTitles?: string[];
  } | null,
): string {
  const order = sectionOrder?.length
    ? sectionOrder
    : ([
        "overdue",
        "todayEvents",
        "pins",
        "onThisDay",
        "rediscover",
        "funfact",
      ] as BriefSectionId[]);
  const lines: string[] = [`# ${labels.title}`];
  for (const id of order) {
    if (!BRIEF_SECTION_IDS.includes(id)) continue;
    switch (id) {
      case "overdue": {
        lines.push("", `## ${labels.overdue}`);
        if (model.overdue.length === 0) lines.push(`- ${labels.empty}`);
        else for (const row of model.overdue.slice(0, 20)) lines.push(`- ${row.text}`);
        break;
      }
      case "todayEvents": {
        lines.push("", `## ${labels.todayEvents}`);
        if (model.todayEvents.length === 0) lines.push(`- ${labels.empty}`);
        else {
          for (const row of model.todayEvents.slice(0, 20)) {
            lines.push(`- ${row.startIso} ${row.title}`);
          }
        }
        break;
      }
      case "pins": {
        lines.push("", `## ${labels.pins}`);
        if (model.pins.length === 0) lines.push(`- ${labels.empty}`);
        else for (const p of model.pins.slice(0, 20)) lines.push(`- ${p}`);
        break;
      }
      case "onThisDay": {
        if (resurface?.onThisDay.length && labels.onThisDay) {
          lines.push("", `## ${labels.onThisDay}`);
          for (const row of resurface.onThisDay.slice(0, 12)) {
            lines.push(`- ${row.label} (${row.reason})`);
          }
        }
        break;
      }
      case "rediscover": {
        if (resurface?.rediscover.length && labels.rediscover) {
          lines.push("", `## ${labels.rediscover}`);
          for (const row of resurface.rediscover.slice(0, 6)) {
            lines.push(`- ${row.label}`);
          }
        }
        break;
      }
      case "funfact": {
        if (funFact?.text.trim()) {
          lines.push("", `## ${funFact.heading}`, funFact.text.trim());
        }
        break;
      }
      case "weather": {
        if (extras?.weatherLine?.trim() && labels.weather) {
          lines.push("", `## ${labels.weather}`, extras.weatherLine.trim());
        }
        break;
      }
      case "headlines": {
        const titles = extras?.headlineTitles?.filter((x) => x.trim()) ?? [];
        if (titles.length && labels.headlines) {
          lines.push("", `## ${labels.headlines}`);
          for (const title of titles.slice(0, 12)) lines.push(`- ${title}`);
        }
        break;
      }
      case "dailies":
      case "priorities":
        break;
    }
  }
  return lines.join("\n");
}

export function briefPrioritiesPrompt(model: MorningBriefModel): string {
  const lines: string[] = [
    "Suggest exactly 3 short priority bullets for today as markdown checklist items.",
    "Use only the context below. Do not invent unrelated work. Reply with markdown only.",
    "",
    `Day: ${model.dayKey}`,
    "",
    "Overdue:",
  ];
  if (model.overdue.length === 0) lines.push("- (none)");
  else {
    for (const t of model.overdue.slice(0, 12)) {
      lines.push(`- ${t.text}${t.dueIso ? ` (${t.dueIso})` : ""}`);
    }
  }
  lines.push("", "Today's events:");
  if (model.todayEvents.length === 0) lines.push("- (none)");
  else {
    for (const e of model.todayEvents.slice(0, 12)) {
      lines.push(`- ${e.startIso} ${e.title}`);
    }
  }
  lines.push("", "Pinned notes:");
  if (model.pins.length === 0) lines.push("- (none)");
  else for (const p of model.pins.slice(0, 12)) lines.push(`- ${p}`);
  return lines.join("\n");
}

/**
 * Short weekday + date for the phone title (#196), e.g. "Fri, Nov 20".
 * Returns the key itself when it isn't `YYYY-MM-DD`.
 */
export function briefShortDay(dayKey: string, locale: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  if (!m) return dayKey;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const opts: Intl.DateTimeFormatOptions = {
    weekday: "short",
    day: "numeric",
    month: "short",
  };
  try {
    return new Intl.DateTimeFormat(locale, opts).format(date);
  } catch {
    return new Intl.DateTimeFormat(undefined, opts).format(date);
  }
}
