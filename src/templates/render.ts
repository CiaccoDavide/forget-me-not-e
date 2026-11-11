/**
 * Note template variable renderer (#116).
 * Unknown `{{…}}` tokens are left untouched so legacy templates stay identical.
 */

export type TemplateContext = {
  title: string;
  /** Anchor calendar day for date vars (Daily/Weekly: that note’s day). */
  date: Date;
  /** Clock source for `{{time}}` (default: now). */
  now?: Date;
  /** BCP-47 locale for weekday / month names. */
  locale?: string;
  clipboard?: string;
  selection?: string;
};

export type RenderResult = {
  text: string;
  /** UTF-16 offset of `{{cursor}}` after removal, or null. */
  cursorOffset: number | null;
};

const TOKEN_RE = /\{\{([^{}]+)\}\}/g;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** ISO week year + week number (Mon-based). */
export function isoWeekParts(d: Date): { year: number; week: number } {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { year: t.getUTCFullYear(), week };
}

function weekdayShort(d: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: "short" }).format(d);
}

function weekdayLong(d: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: "long" }).format(d);
}

function monthLong(d: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, { month: "long" }).format(d);
}

/**
 * Small fixed format set: YYYY MM DD HH mm D ddd dddd MMMM.
 * Unknown letters are copied through.
 */
export function formatDate(d: Date, fmt: string, locale: string): string {
  let out = "";
  let i = 0;
  while (i < fmt.length) {
    if (fmt.startsWith("YYYY", i)) {
      out += String(d.getFullYear());
      i += 4;
    } else if (fmt.startsWith("MMMM", i)) {
      out += monthLong(d, locale);
      i += 4;
    } else if (fmt.startsWith("dddd", i)) {
      out += weekdayLong(d, locale);
      i += 4;
    } else if (fmt.startsWith("ddd", i)) {
      out += weekdayShort(d, locale);
      i += 3;
    } else if (fmt.startsWith("MM", i)) {
      out += pad2(d.getMonth() + 1);
      i += 2;
    } else if (fmt.startsWith("DD", i)) {
      out += pad2(d.getDate());
      i += 2;
    } else if (fmt.startsWith("HH", i)) {
      out += pad2(d.getHours());
      i += 2;
    } else if (fmt.startsWith("mm", i)) {
      out += pad2(d.getMinutes());
      i += 2;
    } else if (fmt[i] === "D") {
      out += String(d.getDate());
      i += 1;
    } else {
      out += fmt[i];
      i += 1;
    }
  }
  return out;
}

function resolveDateToken(
  name: string,
  ctx: TemplateContext,
  locale: string,
): string | null {
  // date | date:FMT | date+1d | date-1d:FMT | date+1w …
  const m = name.match(/^date((?:[+-]\d+)[dw])?(?::(.+))?$/i);
  if (!m) return null;
  let d = new Date(
    ctx.date.getFullYear(),
    ctx.date.getMonth(),
    ctx.date.getDate(),
    ctx.date.getHours(),
    ctx.date.getMinutes(),
  );
  const offset = m[1];
  if (offset) {
    const sign = offset[0] === "-" ? -1 : 1;
    const n = Number(offset.slice(1, -1));
    const unit = offset.slice(-1).toLowerCase();
    if (!Number.isFinite(n)) return null;
    if (unit === "d") d = addDays(d, sign * n);
    else if (unit === "w") d = addDays(d, sign * n * 7);
    else return null;
  }
  const fmt = m[2]?.trim() || "YYYY-MM-DD";
  return formatDate(d, fmt, locale);
}

function resolveToken(raw: string, ctx: TemplateContext): string | null {
  const name = raw.trim();
  if (!name) return null;
  const locale = ctx.locale?.trim() || "en";
  const now = ctx.now ?? new Date();

  if (name === "title") return ctx.title;
  if (name === "time") {
    return `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  }
  if (name === "week") {
    const { year, week } = isoWeekParts(ctx.date);
    return `${year}-W${pad2(week)}`;
  }
  if (name === "weekday") return weekdayLong(ctx.date, locale);
  if (name === "clipboard") return ctx.clipboard ?? "";
  if (name === "selection") return ctx.selection ?? "";
  if (name === "cursor") return "\u0000"; // placeholder removed later

  const dated = resolveDateToken(name, ctx, locale);
  if (dated != null) return dated;

  return null; // leave unknown tokens
}

/**
 * Expand known template variables. `{{cursor}}` is removed and its offset returned.
 */
export function renderTemplate(
  body: string,
  ctx: TemplateContext,
): RenderResult {
  let text = body.replace(TOKEN_RE, (full, inner: string) => {
    const resolved = resolveToken(inner, ctx);
    return resolved == null ? full : resolved;
  });

  let cursorOffset: number | null = null;
  const marker = "\u0000";
  const at = text.indexOf(marker);
  if (at >= 0) {
    cursorOffset = at;
    text = text.split(marker).join("");
  }
  return { text, cursorOffset };
}
