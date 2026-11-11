/**
 * Shared main-mode metadata for the collapsed icon rail (#152) and later #127.
 */
import type { LucideIcon } from "lucide-react";
import {
  Calendar,
  CloudSun,
  FileText,
  Gamepad2,
  Images,
  Kanban,
  Layers,
  Newspaper,
  RefreshCw,
  Settings,
  Sparkles,
  Sun,
  Timer,
  Trash2,
} from "lucide-react";
import type { PerspectiveMainMode } from "../vault/types";

export type ModeNavBadgeCtx = {
  openTaskCount?: number;
  syncAttention?: boolean;
  focusRunning?: boolean;
  cardsDue?: number | null;
  newsUnread?: number | null;
};

export type ModeNavEntry = {
  id: PerspectiveMainMode;
  icon: LucideIcon;
  /** i18n key for the accessible name / tooltip. */
  labelKey: string;
  /** Optional shortcut hint key under `shortcuts.*` (appended to tooltip). */
  shortcutKey?: string;
  badge?: (ctx: ModeNavBadgeCtx) => number | string | null;
};

/** Rail middle order (Settings is pinned separately at the bottom). */
export const MODE_NAV_RAIL: ModeNavEntry[] = [
  {
    id: "note",
    icon: FileText,
    labelKey: "common.notes",
  },
  {
    id: "brief",
    icon: Sun,
    labelKey: "brief.menu",
    badge: (ctx) =>
      ctx.openTaskCount != null && ctx.openTaskCount > 0
        ? ctx.openTaskCount
        : null,
  },
  { id: "insight", icon: Sparkles, labelKey: "insight.title" },
  { id: "library", icon: Images, labelKey: "common.library" },
  { id: "calendar", icon: Calendar, labelKey: "common.calendar" },
  {
    id: "focus",
    icon: Timer,
    labelKey: "common.focus",
    badge: (ctx) => (ctx.focusRunning ? "•" : null),
  },
  { id: "board", icon: Kanban, labelKey: "board.menu" },
  {
    id: "review",
    icon: Layers,
    labelKey: "cards.menu",
    badge: (ctx) =>
      ctx.cardsDue != null && ctx.cardsDue > 0 ? ctx.cardsDue : null,
  },
  {
    id: "news",
    icon: Newspaper,
    labelKey: "news.title",
    badge: (ctx) =>
      ctx.newsUnread != null && ctx.newsUnread > 0 ? ctx.newsUnread : null,
  },
  { id: "weather", icon: CloudSun, labelKey: "weather.panelTitle" },
  { id: "relax", icon: Gamepad2, labelKey: "relax.title" },
  {
    id: "sync",
    icon: RefreshCw,
    labelKey: "common.sync",
    badge: (ctx) => (ctx.syncAttention ? "!" : null),
  },
  {
    id: "trash",
    icon: Trash2,
    labelKey: "common.trash",
  },
];

export const MODE_NAV_SETTINGS: ModeNavEntry = {
  id: "settings",
  icon: Settings,
  labelKey: "common.settings",
};

/** Lookup by id (rail + settings). */
export const MODE_NAV_BY_ID: Record<PerspectiveMainMode, ModeNavEntry> = (() => {
  const map = {} as Record<PerspectiveMainMode, ModeNavEntry>;
  for (const e of MODE_NAV_RAIL) map[e.id] = e;
  map.settings = MODE_NAV_SETTINGS;
  return map;
})();

/** Unique paths from nav history, newest first (Notes flyout Recent). */
export function recentNotePaths(
  navStack: string[],
  opts?: { exclude?: Set<string> | string[]; limit?: number },
): string[] {
  const exclude = new Set(
    Array.isArray(opts?.exclude) ? opts!.exclude : [...(opts?.exclude ?? [])],
  );
  const limit = opts?.limit ?? 15;
  const out: string[] = [];
  const seen = new Set<string>();
  for (let i = navStack.length - 1; i >= 0; i--) {
    const p = navStack[i];
    if (!p || seen.has(p) || exclude.has(p)) continue;
    seen.add(p);
    out.push(p);
    if (out.length >= limit) break;
  }
  return out;
}
