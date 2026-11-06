/** ISO week key `YYYY-Www` (week starts Monday). */
export function isoWeekKey(date = new Date()): string {
  const d = new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()),
  );
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(
    ((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7,
  );
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

/** Vault-relative path for a weekly note. */
export function weeklyNotePath(weekKey: string): string {
  return `Weekly/${weekKey}.md`;
}

export function weeklyNotePathForDate(date = new Date()): string {
  return weeklyNotePath(isoWeekKey(date));
}
