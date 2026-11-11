export type DueUrgency = "overdue" | "soon" | "later";

/** English weekday tokens stored in `@due` / `@event` markers (#115). */
export type WeekdayCode =
  | "mon"
  | "tue"
  | "wed"
  | "thu"
  | "fri"
  | "sat"
  | "sun";

export const WEEKDAY_CODES: readonly WeekdayCode[] = [
  "mon",
  "tue",
  "wed",
  "thu",
  "fri",
  "sat",
  "sun",
] as const;

export const WEEKDAY_CODES_SET = new Set<string>(WEEKDAY_CODES);

/** Calendar unit for interval recurrence. */
export type RecurrenceUnit = "day" | "week" | "month" | "year";

/**
 * Parsed `every:…` rule (#115).
 * Serialized forms: `day`, `2week`, `year`, `weekday`, `mon,thu`, …
 */
export type RecurrenceRule = {
  unit: RecurrenceUnit;
  /** ≥ 1 */
  interval: number;
  /** When set, occurrences land on these weekdays (Mon=first). */
  weekdays: WeekdayCode[] | null;
};

/** @deprecated Prefer RecurrenceRule — kept as an alias for call-site migration. */
export type RecurrenceFreq = RecurrenceRule;

export function isRecurrenceUnit(value: string): value is RecurrenceUnit {
  return (
    value === "day" ||
    value === "week" ||
    value === "month" ||
    value === "year"
  );
}

export function isWeekdayCode(value: string): value is WeekdayCode {
  return WEEKDAY_CODES_SET.has(value);
}

/**
 * Parse the token after `every:` into a rule.
 * Accepts legacy `day|week|month` and the #115 extensions.
 */
export function parseRecurrenceToken(raw: string): RecurrenceRule | null {
  const token = raw.trim().toLowerCase();
  if (!token) return null;

  if (token === "weekday") {
    return {
      unit: "week",
      interval: 1,
      weekdays: ["mon", "tue", "wed", "thu", "fri"],
    };
  }

  if (token.includes(",")) {
    const parts = token.split(",").map((p) => p.trim()).filter(Boolean);
    if (!parts.length || parts.some((p) => !isWeekdayCode(p))) return null;
    const weekdays = parts as WeekdayCode[];
    // Stable unique order Mon→Sun
    const ordered = WEEKDAY_CODES.filter((d) => weekdays.includes(d));
    if (!ordered.length) return null;
    return { unit: "week", interval: 1, weekdays: ordered };
  }

  if (isWeekdayCode(token)) {
    return { unit: "week", interval: 1, weekdays: [token] };
  }

  const m = token.match(/^(\d+)?(day|week|month|year)$/);
  if (!m) return null;
  const interval = m[1] ? Number(m[1]) : 1;
  if (!Number.isFinite(interval) || interval < 1 || interval > 366) return null;
  return {
    unit: m[2] as RecurrenceUnit,
    interval,
    weekdays: null,
  };
}

/** Serialize a rule back to the `every:` token (canonical). */
export function formatRecurrenceToken(rule: RecurrenceRule): string {
  if (rule.weekdays?.length) {
    const days = WEEKDAY_CODES.filter((d) => rule.weekdays!.includes(d));
    const isWeekday =
      days.length === 5 &&
      days[0] === "mon" &&
      days[4] === "fri" &&
      !days.includes("sat") &&
      !days.includes("sun");
    if (isWeekday && rule.interval === 1) return "weekday";
    return days.join(",");
  }
  if (rule.interval === 1) return rule.unit;
  return `${rule.interval}${rule.unit}`;
}

/** True when `value` is a legacy or #115 every-token. */
export function isRecurrenceFreq(value: string): boolean {
  return parseRecurrenceToken(value) != null;
}

export type TaskItem = {
  /** Index among GFM task lines in document order (0-based). */
  taskIndex: number;
  /** 0-based line index in the markdown source. */
  lineIndex: number;
  checked: boolean;
  /** Full line text without trailing newline. */
  line: string;
  /** Task body with marker stripped; may still include @due(...). */
  text: string;
  /** Display text with @due(...) removed. */
  label: string;
  due: Date | null;
  /** Datetime only (`YYYY-MM-DD` or `YYYY-MM-DD HH:MM`), no recurrence. */
  dueIso: string | null;
  /** Local recurrence from `@due(... every:…)`. */
  recurrence: RecurrenceRule | null;
  /** `@waiting(Name)` person/thing parked for. */
  waitingFor: string | null;
  /** `@defer(YYYY-MM-DD[ HH:MM])` park-until datetime. */
  deferIso: string | null;
  defer: Date | null;
  notePath?: string;
};
