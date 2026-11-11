/** Needle tool schemas + local executors for vault / workspace actions. */

import {
  type CapabilityKey,
  hasCapability,
} from "../app/platform";

export type CommandToolName =
  | "create_note"
  | "open_note"
  | "open_daily"
  | "open_weekly"
  | "quick_capture"
  | "clip_web_page"
  | "search_vault"
  | "open_inbox"
  | "open_calendar"
  | "open_focus"
  | "open_settings"
  | "open_library"
  | "open_review"
  | "open_sync"
  | "start_focus"
  | "pause_focus"
  | "resume_focus"
  | "reset_focus"
  | "add_focus_timer"
  | "add_calendar_event"
  | "update_calendar_event"
  | "delete_calendar_event"
  | "sync_now"
  | "export_pdf"
  | "export_html"
  | "export_docx"
  | "read_aloud"
  | "open_weather"
  | "open_relax"
  | "fun_fact"
  | "weather_report"
  | "record_meeting"
  | "run_vault_doctor";

export const COMMAND_TOOLS = [
  {
    name: "create_note",
    description:
      "Create a new empty markdown note and open it. Optional title becomes the file name. Do not use for export, print, save-as PDF/HTML/DOCX, calendar events, search, timers, or opening an existing note.",
    parameters: {
      type: "object",
      properties: {
        title: {
          type: "string",
          description: "Note title or file name without path",
        },
        template: {
          type: "string",
          description:
            "Optional named template id or name from vault Settings templates",
        },
      },
      required: [] as string[],
    },
    triggers: [String.raw`\b(create|new|make)\b.*\b(note|file)\b`],
  },
  {
    name: "open_note",
    description: "Open an existing note by name or path fragment.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Note title or path to find",
        },
      },
      required: ["query"],
    },
    triggers: [String.raw`\b(open|show|go to)\b.*\b(note|file)\b`],
  },
  {
    name: "open_daily",
    description: "Open today's daily note.",
    parameters: { type: "object", properties: {}, required: [] as string[] },
    triggers: [String.raw`\b(daily|today'?s note)\b`],
  },
  {
    name: "open_weekly",
    description: "Open this week's weekly note.",
    parameters: { type: "object", properties: {}, required: [] as string[] },
    triggers: [String.raw`\bweekly\b`],
  },
  {
    name: "quick_capture",
    description: "Quick-capture clipboard or provided text into a Capture note.",
    parameters: {
      type: "object",
      properties: {
        text: {
          type: "string",
          description: "Text to capture; omit to use clipboard",
        },
      },
      required: [] as string[],
    },
    triggers: [String.raw`\b(capture|quick capture|inbox this)\b`],
  },
  {
    name: "clip_web_page",
    description:
      "Save a web page (http or https link) as a markdown note in Clippings for reading later. Use only when the user gives a link to clip, save or read later.",
    parameters: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "The http(s) link of the page to clip",
        },
      },
      required: ["url"],
    },
    triggers: [String.raw`\b(clip|read later|save (this )?(page|article|link))\b`, String.raw`https?://`],
  },
  {
    name: "search_vault",
    description: "Open vault search with a query.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query" },
      },
      required: ["query"],
    },
    triggers: [String.raw`\b(search|find)\b`],
  },
  {
    name: "open_inbox",
    description: "Open the task inbox of open checklist items.",
    parameters: { type: "object", properties: {}, required: [] as string[] },
    triggers: [String.raw`\b(inbox|tasks)\b`],
  },
  {
    name: "open_calendar",
    description: "Open the calendar view.",
    parameters: { type: "object", properties: {}, required: [] as string[] },
    triggers: [String.raw`\bcalendar\b`],
  },
  {
    name: "open_focus",
    description:
      "Open the Focus panel only. Do not start, pause, or reset timers—use start_focus / pause_focus / resume_focus / reset_focus for that.",
    parameters: { type: "object", properties: {}, required: [] as string[] },
    triggers: [String.raw`\b(open|show)\b.*\bfocus\b`],
  },
  {
    name: "open_settings",
    description: "Open Settings.",
    parameters: { type: "object", properties: {}, required: [] as string[] },
    triggers: [String.raw`\bsettings\b`],
  },
  {
    name: "open_library",
    description: "Open the media library.",
    parameters: { type: "object", properties: {}, required: [] as string[] },
    triggers: [String.raw`\b(library|media)\b`],
  },
  {
    name: "open_review",
    description: "Open flashcard review (spaced repetition of tmn-card fences).",
    parameters: { type: "object", properties: {}, required: [] as string[] },
    triggers: [
      String.raw`\b(review|flashcards?|srs|spaced repetition)\b`,
    ],
  },
  {
    name: "open_sync",
    description: "Open GitHub sync.",
    parameters: { type: "object", properties: {}, required: [] as string[] },
    triggers: [String.raw`\bsync\b`],
  },
  {
    name: "open_weather",
    description:
      "Open the Weather panel for the saved city forecast. Use when the user asks to open or show weather, not merely for a spoken summary.",
    parameters: { type: "object", properties: {}, required: [] as string[] },
    triggers: [
      String.raw`\b(open|show)\b.*\b(weather|forecast|meteo)\b`,
    ],
  },
  {
    name: "open_relax",
    description:
      "Open the Relax section (small offline games and the fun fact of the day). Use when the user wants to relax, take a break, or play a game.",
    parameters: { type: "object", properties: {}, required: [] as string[] },
    triggers: [
      String.raw`\b(open|show|play)\b.*\b(relax|games?)\b`,
      String.raw`\brelax\b`,
    ],
  },
  {
    name: "fun_fact",
    description:
      "Tell the user today's fun fact of the day from the bundled offline collection.",
    parameters: { type: "object", properties: {}, required: [] as string[] },
    triggers: [String.raw`\bfun fact\b`, String.raw`\bfact of the day\b`],
  },
  {
    name: "weather_report",
    description:
      "Return a short text forecast for the user's saved weather city (today and the next few days). Use for what is the weather / forecast questions. Fails clearly if no city is set.",
    parameters: { type: "object", properties: {}, required: [] as string[] },
    triggers: [
      String.raw`\b(weather|forecast|meteo|temperature)\b`,
    ],
  },
  {
    name: "record_meeting",
    description:
      "Start meeting capture: record (or process) audio into a Meetings note with transcript, summary, and confirmed action items. On-device only.",
    parameters: { type: "object", properties: {}, required: [] as string[] },
    triggers: [
      String.raw`\b(record|start|capture)\b.*\bmeeting\b`,
      String.raw`\bmeeting (note|capture|recording)\b`,
    ],
  },
  {
    name: "run_vault_doctor",
    description:
      "Open Settings → Vault doctor and scan the vault for broken links, missing media, malformed markers, stale meta, and related issues.",
    parameters: { type: "object", properties: {}, required: [] as string[] },
    triggers: [
      String.raw`\b(vault doctor|doctor the vault|check (the )?vault|vault health)\b`,
    ],
  },
  {
    name: "start_focus",
    description:
      "Open Focus and start the primary timer. kind defaults to countdown. Use for start/run a timer, pomodoro, or stopwatch—not merely opening Focus.",
    parameters: {
      type: "object",
      properties: {
        kind: {
          type: "string",
          enum: ["countdown", "pomodoro", "stopwatch"],
          description: "Timer type to start",
          default: "countdown",
        },
        minutes: {
          type: "integer",
          description: "Duration in minutes (countdown work length / pomodoro work)",
          minimum: 1,
          maximum: 180,
          default: 25,
        },
        seconds: {
          type: "integer",
          description: "Extra seconds added to minutes (optional)",
          minimum: 0,
          maximum: 59,
        },
        break_minutes: {
          type: "integer",
          description: "Pomodoro break length in minutes",
          minimum: 1,
          maximum: 60,
        },
      },
      required: [] as string[],
    },
    triggers: [
      String.raw`\b(start|begin|run)\b.*\b(focus|timer|pomodoro|countdown|stopwatch)\b`,
    ],
  },
  {
    name: "pause_focus",
    description:
      "Pause a Focus timer. Without label, pauses the primary timer; with label, pauses the named timer (case-insensitive).",
    parameters: {
      type: "object",
      properties: {
        label: {
          type: "string",
          description: "Optional timer label to pause (non-primary)",
        },
      },
      required: [] as string[],
    },
    triggers: [String.raw`\bpause\b.*\b(focus|timer|pomodoro|countdown|stopwatch)\b`],
  },
  {
    name: "resume_focus",
    description:
      "Resume a Focus timer. Without label, resumes the primary; with label, resumes the named timer.",
    parameters: {
      type: "object",
      properties: {
        label: {
          type: "string",
          description: "Optional timer label to resume",
        },
      },
      required: [] as string[],
    },
    triggers: [String.raw`\bresume\b.*\b(focus|timer|pomodoro|countdown|stopwatch)\b`],
  },
  {
    name: "reset_focus",
    description:
      "Reset a Focus timer to idle. Without label, resets the primary; with label, resets the named timer.",
    parameters: {
      type: "object",
      properties: {
        label: {
          type: "string",
          description: "Optional timer label to reset",
        },
      },
      required: [] as string[],
    },
    triggers: [
      String.raw`\b(reset|stop|cancel)\b.*\b(focus|timer|pomodoro|countdown|stopwatch)\b`,
    ],
  },
  {
    name: "add_focus_timer",
    description:
      "Add another timer instance in Focus without replacing the primary. Optional kind, minutes, and label for later Needle control.",
    parameters: {
      type: "object",
      properties: {
        kind: {
          type: "string",
          enum: ["countdown", "pomodoro", "stopwatch"],
          default: "countdown",
        },
        minutes: {
          type: "integer",
          minimum: 1,
          maximum: 180,
        },
        label: {
          type: "string",
          description: "Optional display name so pause/resume/reset can target this timer",
        },
      },
      required: [] as string[],
    },
    triggers: [String.raw`\b(add|new)\b.*\b(timer|countdown|pomodoro|stopwatch)\b`],
  },
  {
    name: "add_calendar_event",
    description:
      "Add a calendar event by writing an @event marker into that day's daily note. Use for scheduling meetings/appointments—not for creating empty notes.",
    parameters: {
      type: "object",
      properties: {
        title: {
          type: "string",
          description: "Event title",
        },
        date: {
          type: "string",
          description: "Event date YYYY-MM-DD (local). Defaults to today if omitted.",
        },
        time: {
          type: "string",
          description: "Optional local time HH:MM",
        },
        recurrence: {
          type: "string",
          enum: ["day", "week", "month"],
          description: "Optional repeat",
        },
      },
      required: ["title"],
    },
    triggers: [
      String.raw`\b(add|create|schedule)\b.*\b(event|meeting|appointment|calendar)\b`,
    ],
  },
  {
    name: "update_calendar_event",
    description:
      "Update an existing @event marker matched by title (and optional date). Use to reschedule, rename, or change recurrence—not to create new events.",
    parameters: {
      type: "object",
      properties: {
        title: {
          type: "string",
          description: "Current event title to match",
        },
        date: {
          type: "string",
          description:
            "Optional current event date YYYY-MM-DD to disambiguate matches",
        },
        new_title: {
          type: "string",
          description: "Optional new title",
        },
        new_date: {
          type: "string",
          description: "Optional new date YYYY-MM-DD",
        },
        new_time: {
          type: "string",
          description:
            "Optional new time HH:MM; omit to keep existing time when only date changes",
        },
        recurrence: {
          type: "string",
          enum: ["day", "week", "month", "none"],
          description: "Optional new repeat; none clears recurrence",
        },
      },
      required: ["title"],
    },
    triggers: [
      String.raw`\b(update|change|reschedule|move|rename)\b.*\b(event|meeting|appointment)\b`,
    ],
  },
  {
    name: "delete_calendar_event",
    description:
      "Remove an existing @event marker matched by title (and optional date). Use to cancel or delete a meeting—not for notes.",
    parameters: {
      type: "object",
      properties: {
        title: {
          type: "string",
          description: "Event title to match",
        },
        date: {
          type: "string",
          description:
            "Optional event date YYYY-MM-DD to disambiguate matches",
        },
      },
      required: ["title"],
    },
    triggers: [
      String.raw`\b(delete|remove|cancel)\b.*\b(event|meeting|appointment)\b`,
    ],
  },
  {
    name: "sync_now",
    description: "Run GitHub vault sync now if signed in.",
    parameters: { type: "object", properties: {}, required: [] as string[] },
  },
  {
    name: "export_pdf",
    description:
      "Export or print the currently open note as PDF (print dialog). Use when the user asks to export, save, or print the note as PDF—not for creating notes.",
    parameters: { type: "object", properties: {}, required: [] as string[] },
    triggers: [String.raw`\b(export|print|save)\b.*\bpdf\b`],
  },
  {
    name: "export_html",
    description:
      "Export the currently open note as a standalone HTML file. Use for export/save as HTML—not for creating notes.",
    parameters: { type: "object", properties: {}, required: [] as string[] },
    triggers: [String.raw`\b(export|save)\b.*\bhtml\b`],
  },
  {
    name: "read_aloud",
    description:
      "Start or stop Read aloud for the open note. Use action start (whole note), selection, from_cursor, or stop.",
    parameters: {
      type: "object",
      properties: {
        action: {
          type: "string",
          description: "start | selection | from_cursor | stop",
        },
      },
      required: [] as string[],
    },
    triggers: [
      String.raw`\b(read aloud|read this note|stop reading|speak (this )?note)\b`,
    ],
  },
  {
    name: "export_docx",
    description:
      "Export the currently open note as a Word DOCX file. Use for export/save as DOCX or Word—not for creating notes.",
    parameters: { type: "object", properties: {}, required: [] as string[] },
    triggers: [String.raw`\b(export|save)\b.*\b(docx|word)\b`],
  },
] as const;

/** Capability required to expose a Needle tool (#137). Missing = always available. */
export const TOOL_CAPABILITIES: Partial<Record<CommandToolName, CapabilityKey>> =
  {
    sync_now: "gitSync",
    read_aloud: "readAloud",
    record_meeting: "dictation",
    export_pdf: "printToPdf",
  };

export function availableCommandTools(): (typeof COMMAND_TOOLS)[number][] {
  return COMMAND_TOOLS.filter((tool) => {
    const need = TOOL_CAPABILITIES[tool.name];
    return !need || hasCapability(need);
  });
}

export const COMMAND_KEYWORDS = [
  "note",
  "create",
  "open",
  "search",
  "daily",
  "weekly",
  "capture",
  "inbox",
  "calendar",
  "focus",
  "settings",
  "library",
  "sync",
  "timer",
  "pomodoro",
  "stopwatch",
  "pause",
  "resume",
  "reset",
  "export",
  "pdf",
  "html",
  "docx",
  "print",
  "event",
  "meeting",
  "appointment",
  "schedule",
];

export type FocusKindArg = "countdown" | "pomodoro" | "stopwatch";

export type StartFocusArgs = {
  kind?: FocusKindArg;
  minutes?: number;
  seconds?: number;
  breakMinutes?: number;
};

export type AddFocusTimerArgs = {
  kind?: FocusKindArg;
  minutes?: number;
  label?: string;
};

export type FocusLabelArgs = {
  label?: string;
};

export type AddCalendarEventArgs = {
  title: string;
  date?: string;
  time?: string;
  /** `every:` token (day, 2week, weekday, mon,thu, …) */
  recurrence?: string;
};

export type UpdateCalendarEventArgs = {
  title: string;
  date?: string;
  newTitle?: string;
  newDate?: string;
  newTime?: string;
  /** `every:` token or `none` to clear */
  recurrence?: string;
};

export type DeleteCalendarEventArgs = {
  title: string;
  date?: string;
};

export type CommandHandlers = {
  createNote: (
    title?: string,
    template?: string | null,
  ) => Promise<void> | void;
  openNote: (query: string) => Promise<void> | void;
  openDaily: () => Promise<void> | void;
  openWeekly: () => Promise<void> | void;
  quickCapture: (text?: string) => Promise<void> | void;
  clipWebPage: (url: string) => Promise<void> | void;
  searchVault: (query: string) => Promise<void> | void;
  openInbox: () => void;
  openCalendar: () => void;
  openFocus: () => void;
  openSettings: () => void;
  openLibrary: () => void;
  openReview: () => void;
  openSync: () => void;
  openWeather: () => void;
  openRelax: () => void;
  /** Today's fun fact text for the overlay reply. */
  funFact: () => Promise<string> | string;
  /** Short forecast text for the overlay toast / reply. */
  weatherReport: () => Promise<string> | string;
  /** Open meeting capture overlay (#118). */
  recordMeeting: () => void;
  /** Open Vault doctor and run a scan (#119). */
  runVaultDoctor: () => void;
  startFocus: (args?: StartFocusArgs) => void;
  pauseFocus: (args?: FocusLabelArgs) => void;
  resumeFocus: (args?: FocusLabelArgs) => void;
  resetFocus: (args?: FocusLabelArgs) => void;
  addFocusTimer: (args?: AddFocusTimerArgs) => void;
  addCalendarEvent: (args: AddCalendarEventArgs) => Promise<void> | void;
  updateCalendarEvent: (args: UpdateCalendarEventArgs) => Promise<void> | void;
  deleteCalendarEvent: (args: DeleteCalendarEventArgs) => Promise<void> | void;
  syncNow: () => Promise<void> | void;
  exportPdf: () => Promise<void> | void;
  exportHtml: () => Promise<void> | void;
  exportDocx: () => Promise<void> | void;
  readAloud: (action?: string) => Promise<void> | void;
};

export function asString(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

export function asMinutes(v: unknown, fallback = 25): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(180, Math.max(1, Math.round(n)));
}

export function asFocusKind(v: unknown): FocusKindArg {
  if (v === "pomodoro" || v === "stopwatch" || v === "countdown") return v;
  return "countdown";
}

export function durationMsFromArgs(args: {
  minutes?: unknown;
  seconds?: unknown;
  defaultMinutes?: number;
}): number {
  const minutes = asMinutes(args.minutes, args.defaultMinutes ?? 25);
  const secRaw =
    typeof args.seconds === "number" ? args.seconds : Number(args.seconds);
  const seconds = Number.isFinite(secRaw)
    ? Math.min(59, Math.max(0, Math.round(secRaw)))
    : 0;
  return minutes * 60_000 + seconds * 1000;
}

export async function executeCommandCalls(
  calls: { name: string; arguments?: Record<string, unknown> }[],
  handlers: CommandHandlers,
): Promise<string[]> {
  const done: string[] = [];
  for (const call of calls) {
    const args = call.arguments ?? {};
    switch (call.name as CommandToolName) {
      case "create_note":
        await handlers.createNote(
          asString(args.title),
          asString(args.template) || null,
        );
        done.push("create_note");
        break;
      case "open_note": {
        const q = asString(args.query);
        if (!q) throw new Error("open_note requires query");
        await handlers.openNote(q);
        done.push("open_note");
        break;
      }
      case "open_daily":
        await handlers.openDaily();
        done.push("open_daily");
        break;
      case "open_weekly":
        await handlers.openWeekly();
        done.push("open_weekly");
        break;
      case "quick_capture":
        await handlers.quickCapture(asString(args.text));
        done.push("quick_capture");
        break;
      case "clip_web_page": {
        const url = asString(args.url);
        if (!url) throw new Error("clip_web_page requires url");
        await handlers.clipWebPage(url);
        done.push("clip_web_page");
        break;
      }
      case "search_vault": {
        const q = asString(args.query);
        if (!q) throw new Error("search_vault requires query");
        await handlers.searchVault(q);
        done.push("search_vault");
        break;
      }
      case "open_inbox":
        handlers.openInbox();
        done.push("open_inbox");
        break;
      case "open_calendar":
        handlers.openCalendar();
        done.push("open_calendar");
        break;
      case "open_focus":
        handlers.openFocus();
        done.push("open_focus");
        break;
      case "open_settings":
        handlers.openSettings();
        done.push("open_settings");
        break;
      case "open_library":
        handlers.openLibrary();
        done.push("open_library");
        break;
      case "open_review":
        handlers.openReview();
        done.push("open_review");
        break;
      case "open_sync":
        handlers.openSync();
        done.push("open_sync");
        break;
      case "start_focus":
        handlers.startFocus({
          kind: asFocusKind(args.kind),
          minutes: asMinutes(args.minutes, 25),
          seconds:
            typeof args.seconds === "number"
              ? args.seconds
              : Number(args.seconds) || undefined,
          breakMinutes:
            args.break_minutes != null
              ? asMinutes(args.break_minutes, 5)
              : undefined,
        });
        done.push("start_focus");
        break;
      case "pause_focus":
        handlers.pauseFocus({ label: asString(args.label) });
        done.push("pause_focus");
        break;
      case "resume_focus":
        handlers.resumeFocus({ label: asString(args.label) });
        done.push("resume_focus");
        break;
      case "reset_focus":
        handlers.resetFocus({ label: asString(args.label) });
        done.push("reset_focus");
        break;
      case "add_focus_timer":
        handlers.addFocusTimer({
          kind: asFocusKind(args.kind),
          minutes:
            args.minutes != null ? asMinutes(args.minutes, 25) : undefined,
          label: asString(args.label),
        });
        done.push("add_focus_timer");
        break;
      case "add_calendar_event": {
        const title = asString(args.title);
        if (!title) throw new Error("add_calendar_event requires title");
        const recurrence = args.recurrence;
        await handlers.addCalendarEvent({
          title,
          date: asString(args.date),
          time: asString(args.time),
          recurrence:
            typeof recurrence === "string" &&
            recurrence !== "none" &&
            recurrence.trim()
              ? recurrence.trim()
              : undefined,
        });
        done.push("add_calendar_event");
        break;
      }
      case "update_calendar_event": {
        const title = asString(args.title);
        if (!title) throw new Error("update_calendar_event requires title");
        const recurrence = args.recurrence;
        await handlers.updateCalendarEvent({
          title,
          date: asString(args.date),
          newTitle: asString(args.new_title),
          newDate: asString(args.new_date),
          newTime: asString(args.new_time),
          recurrence:
            typeof recurrence === "string" && recurrence.trim()
              ? recurrence.trim()
              : undefined,
        });
        done.push("update_calendar_event");
        break;
      }
      case "delete_calendar_event": {
        const title = asString(args.title);
        if (!title) throw new Error("delete_calendar_event requires title");
        await handlers.deleteCalendarEvent({
          title,
          date: asString(args.date),
        });
        done.push("delete_calendar_event");
        break;
      }
      case "sync_now":
        await handlers.syncNow();
        done.push("sync_now");
        break;
      case "export_pdf":
        await handlers.exportPdf();
        done.push("export_pdf");
        break;
      case "export_html":
        await handlers.exportHtml();
        done.push("export_html");
        break;
      case "export_docx":
        await handlers.exportDocx();
        done.push("export_docx");
        break;
      case "read_aloud":
        await handlers.readAloud(asString(args.action) ?? "start");
        done.push("read_aloud");
        break;
      case "open_weather":
        handlers.openWeather();
        done.push("open_weather");
        break;
      case "open_relax":
        handlers.openRelax();
        done.push("open_relax");
        break;
      case "fun_fact": {
        const fact = await handlers.funFact();
        done.push(fact.trim() || "fun_fact");
        break;
      }
      case "record_meeting":
        handlers.recordMeeting();
        done.push("record_meeting");
        break;
      case "run_vault_doctor":
        handlers.runVaultDoctor();
        done.push("run_vault_doctor");
        break;
      case "weather_report": {
        const summary = await handlers.weatherReport();
        done.push(summary.trim() || "weather_report");
        break;
      }
      default:
        throw new Error(`Unknown command: ${call.name}`);
    }
  }
  return done;
}

export function buildCommandSystemFacts(opts: {
  locale: string;
  vaultPath?: string | null;
}): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${days[now.getDay()]} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const vault = opts.vaultPath
    ? opts.vaultPath.split(/[/\\]/).filter(Boolean).pop()
    : null;
  const parts = [
    `date: ${date}`,
    `locale: ${opts.locale}`,
    "device: desktop",
  ];
  if (vault) parts.push(`vault: ${vault}`);
  return parts.join("; ");
}

/** Destructive Needle tools that always require confirmation. */
export function isDestructiveCommand(name: string): boolean {
  return name.startsWith("delete_");
}

export function callsIncludeDestructive(
  calls: { name: string }[],
): boolean {
  return calls.some((c) => isDestructiveCommand(c.name));
}

/** Map UI locale to Whistle language codes. */
export function whistleLanguage(
  uiLocale: string,
): string | null {
  const base = uiLocale.split("-")[0]?.toLowerCase() ?? "en";
  if (["en", "de", "fr", "es", "it", "nl", "pl"].includes(base)) return base;
  return null;
}
