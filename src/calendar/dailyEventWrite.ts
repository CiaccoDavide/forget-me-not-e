import {
  composeEventMarker,
  setEventOnLine,
} from "../events/parse";
import { dropEmptyEventLine } from "../events/match";
import type { EventItem } from "../events/types";
import type { RecurrenceFreq } from "../tasks/types";
import { localVault } from "../vault/api";
import { dailyNotePath } from "./dailyNote";

export type DailyEventWriteApi = {
  /** Known note paths in the vault (for existence checks). */
  noteExists: (path: string) => boolean;
  /** Persist active editor before vault writes. */
  persist: () => Promise<void>;
  /** Refresh index after write; optional focus path. */
  refreshNotes: (focusPath?: string | null) => Promise<unknown>;
  /** Currently open note path, if any. */
  activePath: () => string | null;
  /** When writing the active note, update editor buffer instead of disk-only. */
  setActiveContent?: (markdown: string) => void;
};

async function ensureDailyNote(
  dayKey: string,
  api: DailyEventWriteApi,
): Promise<string> {
  const path = dailyNotePath(dayKey);
  await api.persist();
  if (!api.noteExists(path)) {
    try {
      await localVault.createNote(path);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!/already exists/i.test(msg)) throw err;
    }
  }
  return path;
}

async function writeNotePath(
  path: string,
  markdown: string,
  api: DailyEventWriteApi,
): Promise<void> {
  if (api.activePath() === path && api.setActiveContent) {
    api.setActiveContent(markdown);
  } else {
    await localVault.writeNote(path, markdown);
  }
  await api.refreshNotes(path);
}

export async function appendDailyEvent(
  api: DailyEventWriteApi,
  opts: {
    dayKey: string;
    startIso: string;
    title: string;
    endTime?: string | null;
    recurrence?: RecurrenceFreq | null;
  },
): Promise<string> {
  const path = await ensureDailyNote(opts.dayKey, api);
  const current = await localVault.readNote(path);
  const marker = composeEventMarker(
    opts.startIso,
    opts.title,
    opts.recurrence ?? null,
    opts.endTime ?? null,
  );
  const next = current.trimEnd()
    ? `${current.trimEnd()}\n- ${marker}\n`
    : `- ${marker}\n`;
  await writeNotePath(path, next, api);
  return path;
}

export async function updateEventAtLine(
  api: DailyEventWriteApi,
  opts: {
    event: EventItem;
    startIso: string;
    title?: string | null;
    endTime?: string | null;
    recurrence?: RecurrenceFreq | null;
  },
): Promise<void> {
  const path = opts.event.notePath;
  if (!path) throw new Error("Event has no note path");
  await api.persist();
  const current = await localVault.readNote(path);
  const next = setEventOnLine(
    current,
    opts.event.lineIndex,
    opts.startIso,
    opts.title ?? opts.event.title,
    opts.recurrence === undefined ? opts.event.recurrence : opts.recurrence,
    opts.endTime === undefined ? opts.event.endTime ?? null : opts.endTime,
  );
  await writeNotePath(path, next, api);
}

export async function deleteEventAtLine(
  api: DailyEventWriteApi,
  event: EventItem,
): Promise<void> {
  const path = event.notePath;
  if (!path) throw new Error("Event has no note path");
  await api.persist();
  const current = await localVault.readNote(path);
  let next = setEventOnLine(current, event.lineIndex, null);
  next = dropEmptyEventLine(next, event.lineIndex);
  await writeNotePath(path, next, api);
}
