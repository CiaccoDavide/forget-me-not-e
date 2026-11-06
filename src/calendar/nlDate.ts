/** Local natural-language date/time → YYYY-MM-DD + optional HH:MM (en + it). */

export type NaturalDate = {
  date: string;
  time: string | null;
};

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function toDayKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

const WEEKDAYS: Record<string, number> = {
  sunday: 0,
  sun: 0,
  domenica: 0,
  dom: 0,
  monday: 1,
  mon: 1,
  lunedi: 1,
  lunedì: 1,
  lun: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  martedi: 2,
  martedì: 2,
  mar: 2,
  wednesday: 3,
  wed: 3,
  mercoledi: 3,
  mercoledì: 3,
  mer: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  giovedi: 4,
  giovedì: 4,
  gio: 4,
  friday: 5,
  fri: 5,
  venerdi: 5,
  venerdì: 5,
  ven: 5,
  saturday: 6,
  sat: 6,
  sabato: 6,
  sab: 6,
};

const MONTHS: Record<string, number> = {
  january: 0,
  jan: 0,
  gennaio: 0,
  gen: 0,
  february: 1,
  feb: 1,
  febbraio: 1,
  march: 2,
  mar: 2,
  marzo: 2,
  april: 3,
  apr: 3,
  aprile: 3,
  may: 4,
  maggio: 4,
  mag: 4,
  june: 5,
  jun: 5,
  giugno: 5,
  giu: 5,
  july: 6,
  jul: 6,
  luglio: 6,
  lug: 6,
  august: 7,
  aug: 7,
  agosto: 7,
  ago: 7,
  september: 8,
  sep: 8,
  sept: 8,
  settembre: 8,
  set: 8,
  october: 9,
  oct: 9,
  ottobre: 9,
  ott: 9,
  november: 10,
  nov: 10,
  novembre: 10,
  december: 11,
  dec: 11,
  dicembre: 11,
  dic: 11,
};

function parseTimeToken(raw: string): string | null {
  const s = raw.trim().toLowerCase().replace(/\./g, "");
  let m = s.match(/^(\d{1,2}):(\d{2})\s*(a\.?m\.?|p\.?m\.?|am|pm)?$/i);
  if (m) {
    let hh = Number(m[1]);
    const mm = Number(m[2]);
    if (mm > 59 || hh > 23) return null;
    const ap = m[3]?.replace(/\./g, "").toLowerCase();
    if (ap === "pm" && hh < 12) hh += 12;
    if (ap === "am" && hh === 12) hh = 0;
    if (!ap && hh > 23) return null;
    return `${pad2(hh)}:${pad2(mm)}`;
  }
  m = s.match(/^(\d{1,2})\s*(a\.?m\.?|p\.?m\.?|am|pm)$/i);
  if (m) {
    let hh = Number(m[1]);
    if (hh < 1 || hh > 12) return null;
    const ap = m[2].replace(/\./g, "").toLowerCase();
    if (ap === "pm" && hh < 12) hh += 12;
    if (ap === "am" && hh === 12) hh = 0;
    return `${pad2(hh)}:00`;
  }
  m = s.match(/^(\d{1,2})$/);
  if (m) {
    const hh = Number(m[1]);
    if (hh > 23) return null;
    return `${pad2(hh)}:00`;
  }
  return null;
}

function weekdayFromToday(from: Date, weekday: number, forceNext: boolean): Date {
  const cur = from.getDay();
  let delta = (weekday - cur + 7) % 7;
  // "next Friday" / bare "Friday": soonest that weekday; if today, +7 when forced.
  if (delta === 0 && forceNext) delta = 7;
  if (delta === 0 && !forceNext) delta = 0;
  if (forceNext && delta > 0) {
    /* keep upcoming weekday this week */
  }
  return addDays(from, delta);
}

/**
 * Parse phrases like "tomorrow 3pm", "venerdì 15:00", "in 2 days", "2026-11-10".
 * Returns null if nothing usable is found.
 */
export function parseNaturalDate(
  phrase: string,
  now: Date = new Date(),
): NaturalDate | null {
  let text = phrase.trim().toLowerCase();
  if (!text) return null;
  text = text
    .replace(/,/g, " ")
    .replace(/\bat\b/g, " ")
    .replace(/\balle?\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  let time: string | null = null;

  // Pull trailing/embedded time tokens.
  const timePatterns = [
    /\b(\d{1,2}:\d{2}\s*(?:a\.?m\.?|p\.?m\.?|am|pm)?)\b/i,
    /\b(\d{1,2}\s*(?:a\.?m\.?|p\.?m\.?|am|pm))\b/i,
  ];
  for (const re of timePatterns) {
    const m = text.match(re);
    if (m) {
      const parsed = parseTimeToken(m[1]);
      if (parsed) {
        time = parsed;
        text = text.replace(m[0], " ").replace(/\s+/g, " ").trim();
        break;
      }
    }
  }

  const base = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    0,
    0,
    0,
    0,
  );

  // Absolute ISO
  let m = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (m) {
    return { date: m[1], time };
  }

  // D/M/YYYY or D-M-YYYY
  m = text.match(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})\b/);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    const y = Number(m[3]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return { date: `${y}-${pad2(mo)}-${pad2(d)}`, time };
    }
  }

  // D MMM [YYYY]
  m = text.match(
    /\b(\d{1,2})\s+([a-zàèéìòù]+)\.?(?:\s+(\d{4}))?\b/i,
  );
  if (m) {
    const month = MONTHS[m[2].toLowerCase()];
    if (month != null) {
      const d = Number(m[1]);
      const y = m[3] ? Number(m[3]) : base.getFullYear();
      const date = new Date(y, month, d);
      if (date.getMonth() === month && date.getDate() === d) {
        return { date: toDayKey(date), time };
      }
    }
  }

  // MMM D [YYYY]
  m = text.match(
    /\b([a-zàèéìòù]+)\.?\s+(\d{1,2})(?:\s+(\d{4}))?\b/i,
  );
  if (m && MONTHS[m[1].toLowerCase()] != null) {
    const month = MONTHS[m[1].toLowerCase()];
    const d = Number(m[2]);
    const y = m[3] ? Number(m[3]) : base.getFullYear();
    const date = new Date(y, month, d);
    if (date.getMonth() === month && date.getDate() === d) {
      return { date: toDayKey(date), time };
    }
  }

  // in N days|weeks / tra N giorni|settimane
  m = text.match(
    /\b(?:in|tra)\s+(\d+)\s+(days?|day|weeks?|week|giorni|giorno|settimane|settimana)\b/,
  );
  if (m) {
    const n = Number(m[1]);
    const unit = m[2];
    const weeks =
      unit.startsWith("week") || unit.startsWith("settiman");
    return {
      date: toDayKey(addDays(base, weeks ? n * 7 : n)),
      time,
    };
  }

  // today / tomorrow / yesterday
  if (
    /\b(today|oggi)\b/.test(text)
  ) {
    return { date: toDayKey(base), time };
  }
  if (/\b(tomorrow|domani)\b/.test(text)) {
    return { date: toDayKey(addDays(base, 1)), time };
  }
  if (/\b(yesterday|ieri)\b/.test(text)) {
    return { date: toDayKey(addDays(base, -1)), time };
  }

  // [next|prossimo] weekday
  m = text.match(
    /\b(next|prossimo|prossima)?\s*(sunday|sun|domenica|dom|monday|mon|lunedi|lunedì|lun|tuesday|tue|tues|martedi|martedì|mar|wednesday|wed|mercoledi|mercoledì|mer|thursday|thu|thur|thurs|giovedi|giovedì|gio|friday|fri|venerdi|venerdì|ven|saturday|sat|sabato|sab)\b/,
  );
  if (m) {
    const forceNext = Boolean(m[1]);
    const wd = WEEKDAYS[m[2]];
    if (wd != null) {
      return {
        date: toDayKey(weekdayFromToday(base, wd, forceNext)),
        time,
      };
    }
  }

  // Time-only → today
  if (time && !text.trim()) {
    return { date: toDayKey(base), time };
  }

  return null;
}

/** Format for @due / @event ISO body. */
export function naturalDateToIso(parsed: NaturalDate): string {
  return parsed.time ? `${parsed.date} ${parsed.time}` : parsed.date;
}
