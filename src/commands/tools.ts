/** Needle tool schemas + local executors for vault / workspace actions. */

export type CommandToolName =
  | "create_note"
  | "open_note"
  | "open_daily"
  | "open_weekly"
  | "quick_capture"
  | "search_vault"
  | "open_inbox"
  | "open_calendar"
  | "open_focus"
  | "open_settings"
  | "open_library"
  | "open_sync"
  | "start_focus"
  | "sync_now"
  | "export_pdf"
  | "export_html"
  | "export_docx";

export const COMMAND_TOOLS = [
  {
    name: "create_note",
    description:
      "Create a new empty markdown note and open it. Optional title becomes the file name. Do not use for export, print, save-as PDF/HTML/DOCX, search, or opening an existing note.",
    parameters: {
      type: "object",
      properties: {
        title: {
          type: "string",
          description: "Note title or file name without path",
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
    description: "Open the focus / pomodoro panel.",
    parameters: { type: "object", properties: {}, required: [] as string[] },
    triggers: [String.raw`\b(focus|pomodoro|timer)\b`],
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
    name: "open_sync",
    description: "Open GitHub sync.",
    parameters: { type: "object", properties: {}, required: [] as string[] },
    triggers: [String.raw`\bsync\b`],
  },
  {
    name: "start_focus",
    description: "Start a focus countdown linked to the current context.",
    parameters: {
      type: "object",
      properties: {
        minutes: {
          type: "integer",
          description: "Focus length in minutes",
          minimum: 1,
          maximum: 180,
          default: 25,
        },
      },
      required: [] as string[],
    },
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
    name: "export_docx",
    description:
      "Export the currently open note as a Word DOCX file. Use for export/save as DOCX or Word—not for creating notes.",
    parameters: { type: "object", properties: {}, required: [] as string[] },
    triggers: [String.raw`\b(export|save)\b.*\b(docx|word)\b`],
  },
] as const;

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
  "export",
  "pdf",
  "html",
  "docx",
  "print",
];

export type CommandHandlers = {
  createNote: (title?: string) => Promise<void> | void;
  openNote: (query: string) => Promise<void> | void;
  openDaily: () => Promise<void> | void;
  openWeekly: () => Promise<void> | void;
  quickCapture: (text?: string) => Promise<void> | void;
  searchVault: (query: string) => Promise<void> | void;
  openInbox: () => void;
  openCalendar: () => void;
  openFocus: () => void;
  openSettings: () => void;
  openLibrary: () => void;
  openSync: () => void;
  startFocus: (minutes?: number) => void;
  syncNow: () => Promise<void> | void;
  exportPdf: () => Promise<void> | void;
  exportHtml: () => Promise<void> | void;
  exportDocx: () => Promise<void> | void;
};

export function asString(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

export function asMinutes(v: unknown, fallback = 25): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(180, Math.max(1, Math.round(n)));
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
        await handlers.createNote(asString(args.title));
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
      case "open_sync":
        handlers.openSync();
        done.push("open_sync");
        break;
      case "start_focus":
        handlers.startFocus(asMinutes(args.minutes));
        done.push("start_focus");
        break;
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

/** Map UI locale to Whistle language codes. */
export function whistleLanguage(
  uiLocale: string,
): string | null {
  const base = uiLocale.split("-")[0]?.toLowerCase() ?? "en";
  if (["en", "de", "fr", "es", "it", "nl", "pl"].includes(base)) return base;
  return null;
}
