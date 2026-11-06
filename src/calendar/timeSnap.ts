import {
  clockToMinutes,
  eventEndClock,
  eventHasTime,
  minutesToClock,
  normalizeClock,
} from "../events/parse";
import type { EventItem } from "../events/types";
import { DAY_HOUR_END, DAY_HOUR_START } from "./dates";

export const SNAP_MINUTES = 15;
/** Visual duration when `@event` has a start time but no end. */
export const DEFAULT_BLOCK_MINUTES = 60;

export function snapMinutes(total: number): number {
  return Math.round(total / SNAP_MINUTES) * SNAP_MINUTES;
}

export function dayWindowStartMinutes(): number {
  return DAY_HOUR_START * 60;
}

export function dayWindowEndMinutes(): number {
  return DAY_HOUR_END * 60;
}

export function clampToDayWindow(mins: number): number {
  return Math.max(
    dayWindowStartMinutes(),
    Math.min(dayWindowEndMinutes(), mins),
  );
}

export function pointerToMinutes(
  clientY: number,
  gridTop: number,
  gridHeight: number,
): number {
  const ratio = (clientY - gridTop) / Math.max(1, gridHeight);
  const span = dayWindowEndMinutes() - dayWindowStartMinutes();
  return clampToDayWindow(
    snapMinutes(dayWindowStartMinutes() + ratio * span),
  );
}

export function minutesToTopPct(mins: number): number {
  const start = dayWindowStartMinutes();
  const span = dayWindowEndMinutes() - start;
  return ((clampToDayWindow(mins) - start) / span) * 100;
}

export function rangeToHeightPct(startMins: number, endMins: number): number {
  const start = dayWindowStartMinutes();
  const span = dayWindowEndMinutes() - start;
  const a = clampToDayWindow(Math.min(startMins, endMins));
  const b = clampToDayWindow(Math.max(startMins, endMins));
  return (Math.max(SNAP_MINUTES, b - a) / span) * 100;
}

export type TimedBlock = {
  event: EventItem;
  startMins: number;
  endMins: number;
};

export function eventToTimedBlock(event: EventItem): TimedBlock | null {
  if (!eventHasTime(event)) return null;
  const startClock = event.startIso.match(/(\d{2}:\d{2})$/)?.[1];
  if (!startClock) return null;
  const startMins = clockToMinutes(startClock);
  if (startMins == null) return null;
  const endClock = eventEndClock(event) ?? minutesToClock(startMins + DEFAULT_BLOCK_MINUTES);
  let endMins = clockToMinutes(endClock) ?? startMins + DEFAULT_BLOCK_MINUTES;
  if (endMins <= startMins) endMins = startMins + SNAP_MINUTES;
  return { event, startMins, endMins };
}

export function rangeToStartIso(
  dayKey: string,
  startMins: number,
): string {
  return `${dayKey} ${minutesToClock(startMins)}`;
}

export function rangeToEndTime(endMins: number): string {
  return minutesToClock(endMins);
}

export function normalizeDragRange(
  a: number,
  b: number,
  minDuration = SNAP_MINUTES,
): { startMins: number; endMins: number } {
  let start = snapMinutes(Math.min(a, b));
  let end = snapMinutes(Math.max(a, b));
  start = clampToDayWindow(start);
  end = clampToDayWindow(end);
  if (end - start < minDuration) {
    end = clampToDayWindow(start + minDuration);
    if (end - start < minDuration) {
      start = clampToDayWindow(end - minDuration);
    }
  }
  return { startMins: start, endMins: end };
}

export function validateEndAfterStart(
  startIso: string,
  endTime: string | null | undefined,
): string | null {
  if (!endTime) return null;
  const end = normalizeClock(endTime);
  if (!end) return null;
  const start = startIso.match(/(\d{2}:\d{2})$/)?.[1];
  if (!start) return null;
  const sm = clockToMinutes(start);
  const em = clockToMinutes(end);
  if (sm == null || em == null || em <= sm) return null;
  return end;
}
