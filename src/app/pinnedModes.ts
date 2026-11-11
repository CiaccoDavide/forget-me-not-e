import { MODE_NAV_RAIL } from "./modeNav";
import type { PerspectiveMainMode } from "../vault/types";

/** Default pins (#127) — Notes, Brief, Calendar, Focus. */
export const DEFAULT_PINNED_MODES: PerspectiveMainMode[] = [
  "note",
  "brief",
  "calendar",
  "focus",
];

const RAIL_IDS = new Set(MODE_NAV_RAIL.map((e) => e.id));

export function isPinnableMode(id: string): id is PerspectiveMainMode {
  return RAIL_IDS.has(id as PerspectiveMainMode);
}

/**
 * Merge stored pins with the rail registry. Unknown ids dropped; empty /
 * missing storage → defaults. Order is the pin order.
 */
export function resolvePinnedModes(
  stored: readonly string[] | null | undefined,
): PerspectiveMainMode[] {
  if (!stored || stored.length === 0) return DEFAULT_PINNED_MODES.slice();
  const out: PerspectiveMainMode[] = [];
  const seen = new Set<PerspectiveMainMode>();
  for (const raw of stored) {
    if (!isPinnableMode(raw) || seen.has(raw)) continue;
    seen.add(raw);
    out.push(raw);
  }
  return out.length > 0 ? out : DEFAULT_PINNED_MODES.slice();
}

export function togglePinnedMode(
  pins: readonly PerspectiveMainMode[],
  id: PerspectiveMainMode,
): PerspectiveMainMode[] {
  if (!isPinnableMode(id)) return pins.slice();
  if (pins.includes(id)) {
    const next = pins.filter((p) => p !== id);
    return next.length > 0 ? next : DEFAULT_PINNED_MODES.slice();
  }
  return [...pins, id];
}

export function movePinnedMode(
  pins: readonly PerspectiveMainMode[],
  id: PerspectiveMainMode,
  dir: -1 | 1,
): PerspectiveMainMode[] {
  const list = pins.slice();
  const i = list.indexOf(id);
  if (i < 0) return list;
  const j = i + dir;
  if (j < 0 || j >= list.length) return list;
  const tmp = list[i]!;
  list[i] = list[j]!;
  list[j] = tmp;
  return list;
}
