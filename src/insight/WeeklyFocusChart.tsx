import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { listFocusSessions, type FocusSessionEntry } from "../app/config";

const WEEKS = 12;

function isoWeekKey(d: Date): string {
  // ISO week: Thursday-based year + week number
  const date = new Date(
    Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()),
  );
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(
    ((date.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7,
  );
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

function parseSessionDate(ts: string): Date | null {
  const d = new Date(ts);
  if (!Number.isNaN(d.getTime())) return d;
  const m = ts.match(/^(\d{4}-\d{2}-\d{2})/);
  if (!m) return null;
  const parsed = new Date(`${m[1]}T12:00:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function buildWeekRows(
  sessions: FocusSessionEntry[],
): { label: string; minutes: number }[] {
  const byWeek = new Map<string, number>();
  for (const s of sessions) {
    const d = parseSessionDate(s.ts);
    if (!d) continue;
    const key = isoWeekKey(d);
    byWeek.set(key, (byWeek.get(key) ?? 0) + (s.minutes || 0));
  }

  const rows: { label: string; minutes: number }[] = [];
  const today = new Date();
  for (let i = WEEKS - 1; i >= 0; i -= 1) {
    const d = new Date(today);
    d.setDate(d.getDate() - i * 7);
    const key = isoWeekKey(d);
    rows.push({ label: key, minutes: byWeek.get(key) ?? 0 });
  }
  return rows;
}

type Props = {
  /** Remount / refetch when vault notes change. */
  notesCount: number;
};

export function WeeklyFocusChart({ notesCount }: Props) {
  const { t } = useTranslation();
  const [sessions, setSessions] = useState<FocusSessionEntry[]>([]);

  useEffect(() => {
    void listFocusSessions(800)
      .then(setSessions)
      .catch(() => setSessions([]));
  }, [notesCount]);

  const rows = useMemo(() => buildWeekRows(sessions), [sessions]);
  const max = Math.max(1, ...rows.map((r) => r.minutes));
  const total = rows.reduce((n, r) => n + r.minutes, 0);

  return (
    <div className="insight-chart">
      <div className="insight-chart-title">
        {t("insight.weeklyFocus")}
        <span className="muted" style={{ marginInlineStart: "0.5rem", fontWeight: 400 }}>
          {t("insight.weeklyFocusTotal", { count: total })}
        </span>
      </div>
      {total === 0 ? (
        <div className="muted" style={{ fontSize: "0.8rem" }}>
          {t("insight.weeklyFocusEmpty")}
        </div>
      ) : (
        <div className="insight-bars">
          {rows.map((row) => (
            <div key={row.label} className="insight-bar-row">
              <span className="insight-bar-label" title={row.label}>
                {row.label}
              </span>
              <span className="insight-bar-track">
                <span
                  className="insight-bar-fill"
                  style={{ width: `${(row.minutes / max) * 100}%` }}
                />
              </span>
              <span className="insight-bar-count mono">{row.minutes}m</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
