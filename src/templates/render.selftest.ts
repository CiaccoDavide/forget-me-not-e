/**
 * Run: npx vite-node src/templates/render.selftest.ts
 */
import { formatDate, isoWeekParts, renderTemplate } from "./render";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const day = new Date(2026, 10, 11, 15, 30); // Wed 11 Nov 2026

assert(formatDate(day, "YYYY-MM-DD", "en") === "2026-11-11", "ymd");
assert(formatDate(day, "HH:mm", "en") === "15:30", "time fmt");
assert(isoWeekParts(day).week >= 1, "iso week");

const legacy = renderTemplate("# {{title}}\n\n", { title: "Hello", date: day });
assert(legacy.text === "# Hello\n\n", "title");
assert(legacy.cursorOffset == null, "no cursor");

const unknown = renderTemplate("keep {{unknown}}", { title: "x", date: day });
assert(unknown.text === "keep {{unknown}}", "unknown untouched");

const dated = renderTemplate(
  "# {{date:dddd D MMMM}}\n[[Daily/{{date-1d}}]]\n[[Daily/{{date+1d}}]]\n{{week}}",
  { title: "x", date: day, locale: "en" },
);
assert(dated.text.includes("Wednesday"), "weekday long");
assert(dated.text.includes("2026-11-10"), "prev day");
assert(dated.text.includes("2026-11-12"), "next day");
assert(/2026-W\d{2}/.test(dated.text), "week");

const leap = renderTemplate("{{date+1d}}", {
  title: "x",
  date: new Date(2024, 1, 28),
});
assert(leap.text === "2024-02-29", "month boundary");

const yearEdge = isoWeekParts(new Date(2021, 0, 1)); // Fri 1 Jan 2021 → week 53 of 2020
assert(yearEdge.year === 2020 && yearEdge.week === 53, `iso week 53 got ${yearEdge.year}-W${yearEdge.week}`);

const withCursor = renderTemplate("a{{cursor}}b", { title: "x", date: day });
assert(withCursor.text === "ab", "cursor removed");
assert(withCursor.cursorOffset === 1, "cursor offset");

const clip = renderTemplate("{{clipboard}}|{{selection}}", {
  title: "x",
  date: day,
  clipboard: "cb",
  selection: "sel",
});
assert(clip.text === "cb|sel", "clipboard/selection");

console.log("templates/render.selftest: ok");
