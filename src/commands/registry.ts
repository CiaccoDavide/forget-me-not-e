/**
 * Deterministic command palette registry (#117).
 * Titles live under `palette.commands.<id>` in locales.
 */
import type { TFunction } from "i18next";
import { SHORTCUT_CHORDS, type ShortcutChordId } from "./shortcutChords";

export type PaletteGroup =
  | "navigate"
  | "create"
  | "note"
  | "view"
  | "vault"
  | "focus";

export type PaletteContext = {
  hasOpenNote: boolean;
  zenMode: boolean;
  readableMode: boolean;
  sidebarCollapsed: boolean;
};

export type PaletteActions = {
  setMainMode: (mode: string) => void;
  newNote: () => void;
  openDaily: () => void;
  openWeekly: () => void;
  quickCapture: () => void;
  openInbox: () => void;
  openSearch: () => void;
  syncNow: () => void;
  exportPdf: () => void;
  exportHtml: () => void;
  exportDocx: () => void;
  readAloud: () => void;
  toggleZen: () => void;
  toggleReadable: () => void;
  toggleSidebar: () => void;
  openShortcuts: () => void;
  switchVault: () => void;
  openAssist: () => void;
};

export type PaletteCommandDef = {
  id: string;
  /** i18n key under palette.commands.* */
  titleKey: string;
  group: PaletteGroup;
  /** Extra English keywords for fuzzy match across locales. */
  keywords: string[];
  shortcut?: ShortcutChordId;
  when?: (ctx: PaletteContext) => boolean;
  run: (actions: PaletteActions) => void | Promise<void>;
};

export type PaletteCommand = PaletteCommandDef & {
  title: string;
  shortcutKeys?: string;
  groupLabel: string;
};

const DEFS: PaletteCommandDef[] = [
  {
    id: "mode.note",
    titleKey: "palette.commands.modeNote",
    group: "navigate",
    keywords: ["notes", "editor"],
    run: (a) => a.setMainMode("note"),
  },
  {
    id: "mode.brief",
    titleKey: "palette.commands.modeBrief",
    group: "navigate",
    keywords: ["morning", "brief"],
    run: (a) => a.setMainMode("brief"),
  },
  {
    id: "mode.insight",
    titleKey: "palette.commands.modeInsight",
    group: "navigate",
    keywords: ["graph", "insight"],
    run: (a) => a.setMainMode("insight"),
  },
  {
    id: "mode.library",
    titleKey: "palette.commands.modeLibrary",
    group: "navigate",
    keywords: ["media", "library"],
    run: (a) => a.setMainMode("library"),
  },
  {
    id: "mode.calendar",
    titleKey: "palette.commands.modeCalendar",
    group: "navigate",
    keywords: ["calendar", "agenda"],
    run: (a) => a.setMainMode("calendar"),
  },
  {
    id: "mode.focus",
    titleKey: "palette.commands.modeFocus",
    group: "navigate",
    keywords: ["focus", "pomodoro"],
    run: (a) => a.setMainMode("focus"),
  },
  {
    id: "mode.board",
    titleKey: "palette.commands.modeBoard",
    group: "navigate",
    keywords: ["board", "kanban"],
    run: (a) => a.setMainMode("board"),
  },
  {
    id: "mode.review",
    titleKey: "palette.commands.modeReview",
    group: "navigate",
    keywords: ["flashcards", "review", "srs"],
    run: (a) => a.setMainMode("review"),
  },
  {
    id: "mode.news",
    titleKey: "palette.commands.modeNews",
    group: "navigate",
    keywords: ["news", "rss"],
    run: (a) => a.setMainMode("news"),
  },
  {
    id: "mode.weather",
    titleKey: "palette.commands.modeWeather",
    group: "navigate",
    keywords: ["weather", "forecast"],
    run: (a) => a.setMainMode("weather"),
  },
  {
    id: "mode.relax",
    titleKey: "palette.commands.modeRelax",
    group: "navigate",
    keywords: ["relax", "games"],
    run: (a) => a.setMainMode("relax"),
  },
  {
    id: "mode.sync",
    titleKey: "palette.commands.modeSync",
    group: "navigate",
    keywords: ["sync", "github"],
    run: (a) => a.setMainMode("sync"),
  },
  {
    id: "mode.settings",
    titleKey: "palette.commands.modeSettings",
    group: "navigate",
    keywords: ["settings", "preferences"],
    shortcut: "openSettings",
    run: (a) => a.setMainMode("settings"),
  },
  {
    id: "mode.trash",
    titleKey: "palette.commands.modeTrash",
    group: "navigate",
    keywords: ["trash", "deleted"],
    run: (a) => a.setMainMode("trash"),
  },
  {
    id: "create.note",
    titleKey: "palette.commands.createNote",
    group: "create",
    keywords: ["new note", "create"],
    shortcut: "newNote",
    run: (a) => a.newNote(),
  },
  {
    id: "create.daily",
    titleKey: "palette.commands.createDaily",
    group: "create",
    keywords: ["daily note", "today"],
    shortcut: "dailyNote",
    run: (a) => a.openDaily(),
  },
  {
    id: "create.weekly",
    titleKey: "palette.commands.createWeekly",
    group: "create",
    keywords: ["weekly note"],
    shortcut: "weeklyNote",
    run: (a) => a.openWeekly(),
  },
  {
    id: "create.capture",
    titleKey: "palette.commands.quickCapture",
    group: "create",
    keywords: ["quick capture", "clipboard"],
    shortcut: "quickCapture",
    run: (a) => a.quickCapture(),
  },
  {
    id: "navigate.inbox",
    titleKey: "palette.commands.openInbox",
    group: "navigate",
    keywords: ["inbox", "tasks"],
    shortcut: "taskInbox",
    run: (a) => a.openInbox(),
  },
  {
    id: "navigate.search",
    titleKey: "palette.commands.openSearch",
    group: "navigate",
    keywords: ["search", "find in vault"],
    shortcut: "search",
    run: (a) => a.openSearch(),
  },
  {
    id: "vault.sync",
    titleKey: "palette.commands.syncNow",
    group: "vault",
    keywords: ["sync now", "push", "pull"],
    run: (a) => a.syncNow(),
  },
  {
    id: "vault.switch",
    titleKey: "palette.commands.switchVault",
    group: "vault",
    keywords: ["switch vault", "open vault"],
    run: (a) => a.switchVault(),
  },
  {
    id: "note.exportPdf",
    titleKey: "palette.commands.exportPdf",
    group: "note",
    keywords: ["export pdf", "print"],
    when: (c) => c.hasOpenNote,
    run: (a) => a.exportPdf(),
  },
  {
    id: "note.exportHtml",
    titleKey: "palette.commands.exportHtml",
    group: "note",
    keywords: ["export html"],
    when: (c) => c.hasOpenNote,
    run: (a) => a.exportHtml(),
  },
  {
    id: "note.exportDocx",
    titleKey: "palette.commands.exportDocx",
    group: "note",
    keywords: ["export docx", "word"],
    when: (c) => c.hasOpenNote,
    run: (a) => a.exportDocx(),
  },
  {
    id: "note.readAloud",
    titleKey: "palette.commands.readAloud",
    group: "note",
    keywords: ["read aloud", "tts", "speak"],
    shortcut: "readAloud",
    when: (c) => c.hasOpenNote,
    run: (a) => a.readAloud(),
  },
  {
    id: "view.zen",
    titleKey: "palette.commands.toggleZen",
    group: "view",
    keywords: ["zen mode", "distraction free"],
    shortcut: "zenMode",
    run: (a) => a.toggleZen(),
  },
  {
    id: "view.readable",
    titleKey: "palette.commands.toggleReadable",
    group: "view",
    keywords: ["readable mode", "preview"],
    shortcut: "readableMode",
    run: (a) => a.toggleReadable(),
  },
  {
    id: "view.sidebar",
    titleKey: "palette.commands.toggleSidebar",
    group: "view",
    keywords: ["sidebar", "collapse", "rail"],
    shortcut: "toggleSidebar",
    run: (a) => a.toggleSidebar(),
  },
  {
    id: "view.assist",
    titleKey: "palette.commands.openAssist",
    group: "view",
    keywords: ["assist", "chat"],
    shortcut: "assist",
    run: (a) => a.openAssist(),
  },
  {
    id: "view.shortcuts",
    titleKey: "palette.commands.openShortcuts",
    group: "view",
    keywords: ["shortcuts", "cheatsheet", "keyboard"],
    shortcut: "shortcutsHelp",
    run: (a) => a.openShortcuts(),
  },
];

export function paletteCommandDefs(): readonly PaletteCommandDef[] {
  return DEFS;
}

export function buildPaletteCommands(
  t: TFunction,
  ctx: PaletteContext,
): PaletteCommand[] {
  return DEFS.filter((d) => !d.when || d.when(ctx)).map((d) => ({
    ...d,
    title: t(d.titleKey),
    shortcutKeys: d.shortcut ? SHORTCUT_CHORDS[d.shortcut] : undefined,
    groupLabel: t(`palette.groups.${d.group}`),
  }));
}

function scoreCommand(cmd: PaletteCommand, q: string): number {
  const needle = q.trim().toLowerCase();
  if (!needle) return 1;
  const hay = [cmd.id, cmd.title, ...cmd.keywords, cmd.groupLabel]
    .join(" ")
    .toLowerCase();
  if (hay.includes(needle)) return 100 - Math.min(40, hay.indexOf(needle));
  const parts = needle.split(/\s+/).filter(Boolean);
  let score = 0;
  for (const p of parts) {
    if (hay.includes(p)) score += 20;
    else return 0;
  }
  return score;
}

export function filterPaletteCommands(
  commands: PaletteCommand[],
  query: string,
  recentIds: string[] = [],
): PaletteCommand[] {
  const q = query.replace(/^\s*>+\s*/, "").trim();
  if (!q) {
    const recent = recentIds
      .map((id) => commands.find((c) => c.id === id))
      .filter((c): c is PaletteCommand => Boolean(c));
    const rest = commands.filter((c) => !recentIds.includes(c.id));
    return [...recent, ...rest].slice(0, 40);
  }
  return commands
    .map((c) => ({ c, s: scoreCommand(c, q) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.c.title.localeCompare(b.c.title))
    .map((x) => x.c)
    .slice(0, 40);
}

const RECENT_KEY = "fmn-palette-recent";

export function loadRecentCommandIds(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === "string").slice(0, 12);
  } catch {
    return [];
  }
}

export function pushRecentCommandId(id: string): void {
  try {
    const next = [id, ...loadRecentCommandIds().filter((x) => x !== id)].slice(
      0,
      12,
    );
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}
