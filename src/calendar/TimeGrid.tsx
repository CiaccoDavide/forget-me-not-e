import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFormFactor } from "../app/platform";
import type { EventItem } from "../events/types";
import { DAY_HOUR_END, DAY_HOUR_START } from "./dates";
import {
  DEFAULT_BLOCK_MINUTES,
  eventToTimedBlock,
  minutesToTopPct,
  normalizeDragRange,
  pointerToMinutes,
  rangeToEndTime,
  rangeToHeightPct,
  rangeToStartIso,
  SNAP_MINUTES,
  type TimedBlock,
} from "./timeSnap";

export type CreateBlockPayload = {
  dayKey: string;
  startIso: string;
  endTime: string;
};

export type UpdateBlockPayload = {
  event: EventItem;
  startIso: string;
  endTime: string;
};

type Props = {
  dayKey: string;
  events: EventItem[];
  compact?: boolean;
  onOpenEvent: (event: EventItem) => void;
  onCreateBlock: (payload: CreateBlockPayload) => void;
  onUpdateBlock: (payload: UpdateBlockPayload) => void;
};

type LiveDraft =
  | { kind: "create"; a: number; b: number }
  | {
      kind: "move" | "resize-start" | "resize-end";
      block: TimedBlock;
      baseStart: number;
      baseEnd: number;
      pointerOrigin: number;
      liveStart: number;
      liveEnd: number;
    };

export function TimeGrid({
  dayKey,
  events,
  compact = false,
  onOpenEvent,
  onCreateBlock,
  onUpdateBlock,
}: Props) {
  const { t } = useTranslation();
  const formFactor = useFormFactor();
  const touchFriendly = formFactor !== "desktop";
  const gridRef = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState<LiveDraft | null>(null);
  const liveRef = useRef<LiveDraft | null>(null);
  liveRef.current = live;

  const blocks = events
    .map(eventToTimedBlock)
    .filter((b): b is TimedBlock => Boolean(b));

  const hours = Array.from(
    { length: DAY_HOUR_END - DAY_HOUR_START },
    (_, i) => DAY_HOUR_START + i,
  );

  const resolvePointer = useCallback((clientY: number) => {
    const el = gridRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return pointerToMinutes(clientY, rect.top, rect.height);
  }, []);

  const endGesture = useCallback(() => {
    const cur = liveRef.current;
    setLive(null);
    if (!cur) return;
    if (cur.kind === "create") {
      const { startMins, endMins } = normalizeDragRange(
        cur.a,
        cur.b,
        Math.abs(cur.a - cur.b) < SNAP_MINUTES
          ? DEFAULT_BLOCK_MINUTES
          : SNAP_MINUTES,
      );
      onCreateBlock({
        dayKey,
        startIso: rangeToStartIso(dayKey, startMins),
        endTime: rangeToEndTime(endMins),
      });
      return;
    }
    const { startMins, endMins } = normalizeDragRange(
      cur.liveStart,
      cur.liveEnd,
      SNAP_MINUTES,
    );
    onUpdateBlock({
      event: cur.block.event,
      startIso: rangeToStartIso(dayKey, startMins),
      endTime: rangeToEndTime(endMins),
    });
  }, [dayKey, onCreateBlock, onUpdateBlock]);

  useEffect(() => {
    if (!live) return;
    const onUp = () => endGesture();
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [live, endGesture]);

  const onGridPointerMove = (e: React.PointerEvent) => {
    const cur = liveRef.current;
    if (!cur) return;
    const mins = resolvePointer(e.clientY);
    if (mins == null) return;
    if (cur.kind === "create") {
      setLive({ ...cur, b: mins });
      return;
    }
    const d = mins - cur.pointerOrigin;
    const min = DAY_HOUR_START * 60;
    const max = DAY_HOUR_END * 60;
    if (cur.kind === "move") {
      const span = cur.baseEnd - cur.baseStart;
      let liveStart = cur.baseStart + d;
      let liveEnd = liveStart + span;
      if (liveStart < min) {
        liveStart = min;
        liveEnd = liveStart + span;
      }
      if (liveEnd > max) {
        liveEnd = max;
        liveStart = liveEnd - span;
      }
      setLive({ ...cur, liveStart, liveEnd });
      return;
    }
    if (cur.kind === "resize-start") {
      let liveStart = Math.min(cur.baseEnd - SNAP_MINUTES, cur.baseStart + d);
      liveStart = Math.max(min, liveStart);
      setLive({ ...cur, liveStart, liveEnd: cur.baseEnd });
      return;
    }
    let liveEnd = Math.max(cur.baseStart + SNAP_MINUTES, cur.baseEnd + d);
    liveEnd = Math.min(max, liveEnd);
    setLive({ ...cur, liveStart: cur.baseStart, liveEnd });
  };

  const preview =
    live?.kind === "create"
      ? normalizeDragRange(
          live.a,
          live.b,
          Math.abs(live.a - live.b) < SNAP_MINUTES
            ? DEFAULT_BLOCK_MINUTES
            : SNAP_MINUTES,
        )
      : null;

  const createAtClientY = (clientY: number) => {
    const mins = resolvePointer(clientY);
    if (mins == null) return;
    const { startMins, endMins } = normalizeDragRange(
      mins,
      mins,
      DEFAULT_BLOCK_MINUTES,
    );
    onCreateBlock({
      dayKey,
      startIso: rangeToStartIso(dayKey, startMins),
      endTime: rangeToEndTime(endMins),
    });
  };

  return (
    <div
      className={`calendar-time-grid${compact ? " compact" : ""}`}
      ref={gridRef}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        if ((e.target as HTMLElement).closest(".calendar-time-block")) return;
        // Phone/tablet: keep vertical scroll free; create on tap instead of drag (#141).
        if (touchFriendly) return;
        e.preventDefault();
        const mins = resolvePointer(e.clientY);
        if (mins == null) return;
        setLive({ kind: "create", a: mins, b: mins });
      }}
      onClick={(e) => {
        if (!touchFriendly) return;
        if ((e.target as HTMLElement).closest(".calendar-time-block")) return;
        createAtClientY(e.clientY);
      }}
      onPointerMove={touchFriendly ? undefined : onGridPointerMove}
      role="presentation"
      title={t("calendar.timeBlockHint")}
    >
      <div className="calendar-time-grid-hours" aria-hidden>
        {hours.map((hour) => (
          <div key={hour} className="calendar-time-grid-hour">
            <span className="mono muted">
              {`${String(hour).padStart(2, "0")}:00`}
            </span>
          </div>
        ))}
      </div>
      <div className="calendar-time-grid-lane">
        {blocks.map((block) => {
          const isLive =
            live &&
            live.kind !== "create" &&
            live.block.event.lineIndex === block.event.lineIndex &&
            live.block.event.notePath === block.event.notePath;
          const startMins = isLive ? live.liveStart : block.startMins;
          const endMins = isLive ? live.liveEnd : block.endMins;
          return (
            <div
              key={`${block.event.notePath}:${block.event.lineIndex}:${block.event.startIso}`}
              className="calendar-time-block"
              style={{
                top: `${minutesToTopPct(startMins)}%`,
                height: `${rangeToHeightPct(startMins, endMins)}%`,
              }}
              onPointerDown={(e) => {
                e.stopPropagation();
                if (e.button !== 0) return;
                // Phone/tablet: tap opens the event; drag-move/resize stays desktop (#141).
                if (touchFriendly) return;
                const handle = (e.target as HTMLElement).dataset.handle;
                const pointerOrigin = resolvePointer(e.clientY);
                if (pointerOrigin == null) return;
                const kind =
                  handle === "start"
                    ? "resize-start"
                    : handle === "end"
                      ? "resize-end"
                      : "move";
                setLive({
                  kind,
                  block,
                  baseStart: block.startMins,
                  baseEnd: block.endMins,
                  pointerOrigin,
                  liveStart: block.startMins,
                  liveEnd: block.endMins,
                });
              }}
              onClick={(e) => {
                if (!touchFriendly) return;
                e.stopPropagation();
                onOpenEvent(block.event);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onOpenEvent(block.event);
              }}
            >
              <div
                className="calendar-time-block-handle start"
                data-handle="start"
              />
              <div className="calendar-time-block-body">
                <span className="calendar-time-block-title">
                  {block.event.title.trim() || t("calendar.defaultEventTitle")}
                </span>
                {!compact && (
                  <span className="mono muted calendar-time-block-time">
                    {rangeToEndTime(startMins)}–{rangeToEndTime(endMins)}
                  </span>
                )}
              </div>
              <div
                className="calendar-time-block-handle end"
                data-handle="end"
              />
            </div>
          );
        })}
        {preview && (
          <div
            className="calendar-time-block draft"
            style={{
              top: `${minutesToTopPct(preview.startMins)}%`,
              height: `${rangeToHeightPct(preview.startMins, preview.endMins)}%`,
            }}
          />
        )}
      </div>
    </div>
  );
}
