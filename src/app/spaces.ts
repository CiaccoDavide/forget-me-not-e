import type { LucideIcon } from "lucide-react";
import {
  BookOpen,
  Briefcase,
  Calendar,
  Code2,
  Focus,
  Folder,
  Home,
  Layers,
  Sparkles,
  Star,
} from "lucide-react";
import type { Perspective, PerspectiveMainMode } from "../vault/types";

export const SPACE_ICON_IDS = [
  "Briefcase",
  "Home",
  "BookOpen",
  "Code2",
  "Sparkles",
  "Calendar",
  "Focus",
  "Folder",
  "Star",
  "Layers",
] as const;

export type SpaceIconId = (typeof SPACE_ICON_IDS)[number];

const SPACE_ICONS: Record<SpaceIconId, LucideIcon> = {
  Briefcase,
  Home,
  BookOpen,
  Code2,
  Sparkles,
  Calendar,
  Focus,
  Folder,
  Star,
  Layers,
};

/** All `mainMode` ids — keep in sync with `PerspectiveMainMode` / modeNav (#149). */
export const MAIN_MODES: readonly PerspectiveMainMode[] = [
  "note",
  "brief",
  "insight",
  "library",
  "calendar",
  "focus",
  "sync",
  "settings",
  "trash",
  "board",
  "review",
  "news",
  "weather",
  "relax",
] as const;

export function normalizeSpaceIcon(
  value: string | null | undefined,
): SpaceIconId | null {
  if (!value) return null;
  return (SPACE_ICON_IDS as readonly string[]).includes(value)
    ? (value as SpaceIconId)
    : null;
}

export function spaceIconComponent(
  value: string | null | undefined,
): LucideIcon {
  const id = normalizeSpaceIcon(value);
  return id ? SPACE_ICONS[id] : Layers;
}

export function normalizeShortcutSlot(
  value: number | null | undefined,
): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  const n = Math.floor(Number(value));
  if (n < 1 || n > 9) return null;
  return n;
}

export function normalizePerspectiveMainMode(
  value: string | null | undefined,
): PerspectiveMainMode | null {
  if (!value) return null;
  return (MAIN_MODES as readonly string[]).includes(value)
    ? (value as PerspectiveMainMode)
    : null;
}

const ACCENT_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function normalizeSpaceAccent(
  value: string | null | undefined,
): string | null {
  const raw = value?.trim() ?? "";
  if (!raw) return null;
  if (!ACCENT_RE.test(raw)) return null;
  if (raw.length === 4) {
    const r = raw[1]!;
    const g = raw[2]!;
    const b = raw[3]!;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return raw.toLowerCase();
}

/** Assign `slot` to `id`, clearing it from every other perspective. */
export function withUniqueShortcutSlot(
  list: Perspective[],
  id: string,
  slot: number | null,
): Perspective[] {
  const nextSlot = normalizeShortcutSlot(slot);
  return list.map((p) => {
    if (p.id === id) return { ...p, shortcutSlot: nextSlot };
    if (nextSlot != null && p.shortcutSlot === nextSlot) {
      return { ...p, shortcutSlot: null };
    }
    return p;
  });
}

export function findPerspectiveBySlot(
  list: Perspective[],
  slot: number,
): Perspective | undefined {
  const n = normalizeShortcutSlot(slot);
  if (n == null) return undefined;
  return list.find((p) => p.shortcutSlot === n);
}
