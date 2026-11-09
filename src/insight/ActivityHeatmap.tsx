import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { listFocusSessions, type FocusSessionEntry } from "../app/config";
import type { NoteEntry } from "../vault/types";

const WEEKS = 16;
const DAYS = 7;

type DayCell = {
  key: string;
  date: Date;
  intensity: number;
  hasDaily: boolean;
  focusMinutes: number;
};

function localDayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function parseSessionDay(ts: string): string | null {
  const m = ts.match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1]!;
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return null;
  return localDayKey(d);
}

function buildGrid(
  notes: NoteEntry[],
  sessions: FocusSessionEntry[],
): DayCell[] {
  const dailySet = new Set(
    notes
      .map((n) => n.path.replace(/\\/g, "/"))
      .filter((p) => /^Daily\/\d{4}-\d{2}-\d{2}\.md$/i.test(p))
      .map((p) => p.slice("Daily/".length, -".md".length)),
  );

  const focusByDay = new Map<string, number>();
  for (const s of sessions) {
    const key = parseSessionDay(s.ts);
    if (!key) continue;
    focusByDay.set(key, (focusByDay.get(key) ?? 0) + (s.minutes || 0));
  }

  const today = startOfLocalDay(new Date());
  // Align grid end to today; start Monday-ish columns (Sun=0 → shift so columns are weeks).
  const end = today;
  const totalDays = WEEKS * DAYS;
  const start = new Date(end);
  start.setDate(start.getDate() - (totalDays - 1));

  const cells: DayCell[] = [];
  for (let i = 0; i < totalDays; i++) {
    const date = new Date(start);
    date.setDate(start.getDate() + i);
    const key = localDayKey(date);
    const hasDaily = dailySet.has(key);
    const focusMinutes = focusByDay.get(key) ?? 0;
    let intensity = 0;
    if (hasDaily) intensity += 1;
    if (focusMinutes > 0) intensity += 1;
    if (focusMinutes >= 25) intensity += 1;
    if (focusMinutes >= 50) intensity += 1;
    cells.push({ key, date, intensity, hasDaily, focusMinutes });
  }
  return cells;
}

function computeStreaks(cells: DayCell[]): {
  current: number;
  longest: number;
} {
  const active = new Set(
    cells.filter((c) => c.intensity > 0).map((c) => c.key),
  );
  let longest = 0;
  let run = 0;
  for (const c of cells) {
    if (active.has(c.key)) {
      run += 1;
      longest = Math.max(longest, run);
    } else {
      run = 0;
    }
  }
  let current = 0;
  for (let i = cells.length - 1; i >= 0; i--) {
    const c = cells[i]!;
    if (active.has(c.key)) current += 1;
    else if (i === cells.length - 1) break; // today empty → streak 0
    else break;
  }
  // If today empty, still count consecutive days ending yesterday
  if (cells.length && !active.has(cells[cells.length - 1]!.key)) {
    current = 0;
    for (let i = cells.length - 2; i >= 0; i--) {
      if (active.has(cells[i]!.key)) current += 1;
      else break;
    }
  }
  return { current, longest };
}

type Props = {
  notes: NoteEntry[];
  onOpenDaily: (dayKey: string) => void;
};

export function ActivityHeatmap({ notes, onOpenDaily }: Props) {
  const { t } = useTranslation();
  const [sessions, setSessions] = useState<FocusSessionEntry[]>([]);

  useEffect(() => {
    void listFocusSessions(400)
      .then(setSessions)
      .catch(() => setSessions([]));
  }, [notes.length]);

  const cells = useMemo(
    () => buildGrid(notes, sessions),
    [notes, sessions],
  );
  const streaks = useMemo(() => computeStreaks(cells), [cells]);
  const maxIntensity = Math.max(1, ...cells.map((c) => c.intensity));

  // Column-major weeks for CSS grid of 7 rows × N cols
  const weeks: DayCell[][] = [];
  for (let w = 0; w < WEEKS; w++) {
    weeks.push(cells.slice(w * DAYS, w * DAYS + DAYS));
  }

  return (
    <section className="insight-chart insight-heatmap">
      <div className="insight-chart-title">
        {t("insight.activity")}
        <span className="muted" style={{ marginInlineStart: "0.5rem" }}>
          {t("insight.streakSummary", {
            current: streaks.current,
            longest: streaks.longest,
          })}
        </span>
      </div>
      <p className="sync-help muted">{t("insight.activityHelp")}</p>
      <div className="heatmap-grid" role="grid" aria-label={t("insight.activity")}>
        {weeks.map((week, wi) => (
          <div key={wi} className="heatmap-week">
            {week.map((cell) => {
              const level = Math.round(
                (cell.intensity / maxIntensity) * 4,
              );
              return (
                <button
                  key={cell.key}
                  type="button"
                  className={`heatmap-cell level-${level}${cell.intensity > 0 ? " active" : ""}`}
                  title={`${cell.key}${cell.hasDaily ? " · daily" : ""}${cell.focusMinutes ? ` · ${cell.focusMinutes}m focus` : ""}`}
                  aria-label={cell.key}
                  onClick={() => onOpenDaily(cell.key)}
                />
              );
            })}
          </div>
        ))}
      </div>
      <div className="heatmap-legend muted">
        <span>{t("insight.less")}</span>
        {[0, 1, 2, 3, 4].map((l) => (
          <span key={l} className={`heatmap-cell level-${l}`} aria-hidden />
        ))}
        <span>{t("insight.more")}</span>
      </div>
    </section>
  );
}
