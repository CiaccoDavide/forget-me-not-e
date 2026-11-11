/**
 * Run: npx --yes vite-node src/funfact/facts.selftest.ts
 *
 * Fun fact of the day (#130): dataset schema, and a daily pick that is
 * deterministic and does not repeat until every fact has been shown.
 */
import { readFileSync } from "node:fs";
import {
  FUN_FACT_MAX_LENGTH,
  dayNumber,
  factForDay,
  factIndexForStep,
  factToMarkdown,
  visibleFacts,
  type FunFact,
} from "./facts";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const facts = JSON.parse(readFileSync("src/funfact/data/en.json", "utf8")) as FunFact[];
const en = JSON.parse(readFileSync("locales/en.json", "utf8")) as {
  funfact?: { categories?: Record<string, string> };
};

// --- dataset schema
assert(facts.length >= 60, `expected at least 60 facts, got ${facts.length}`);
const ids = new Set<string>();
const texts = new Set<string>();
for (const f of facts) {
  assert(/^[a-z0-9-]+$/.test(f.id), `bad id ${f.id}`);
  assert(!ids.has(f.id), `duplicate id ${f.id}`);
  ids.add(f.id);
  assert(f.text.trim() === f.text && f.text.length > 0, `${f.id}: empty/untrimmed text`);
  assert(f.text.length <= FUN_FACT_MAX_LENGTH, `${f.id}: text too long (${f.text.length})`);
  assert(/[.!?”"]$/.test(f.text), `${f.id}: text should end a sentence`);
  assert(!texts.has(f.text), `${f.id}: duplicate text`);
  texts.add(f.text);
  assert(f.source?.title?.trim(), `${f.id}: missing source title`);
  assert(/^https:\/\/\S+$/.test(f.source?.url ?? ""), `${f.id}: source url must be https`);
  assert(en.funfact?.categories?.[f.category], `${f.id}: category ${f.category} has no en.json label`);
}

// --- day numbers
assert(dayNumber("1970-01-02") === 1, "day number");
assert(dayNumber("2026-03-01") - dayNumber("2026-02-28") === 1, "non-leap Feb");
assert(dayNumber("2028-03-01") - dayNumber("2028-02-28") === 2, "leap Feb");
assert(dayNumber("nope") === 0, "bad key");

// --- no repeats within a cycle, no back-to-back repeat at a reshuffle
for (const n of [2, 3, 7, facts.length]) {
  let last = -1;
  for (let cycle = 0; cycle < 6; cycle += 1) {
    const seen = new Set<number>();
    for (let pos = 0; pos < n; pos += 1) {
      const idx = factIndexForStep(n, cycle * n + pos);
      assert(idx >= 0 && idx < n, "index in range");
      assert(!seen.has(idx), `n=${n} cycle=${cycle}: repeat inside a cycle`);
      seen.add(idx);
      assert(idx !== last, `n=${n} cycle=${cycle}: same fact two days in a row`);
      last = idx;
    }
    assert(seen.size === n, "cycle covers every fact");
  }
}
assert(factIndexForStep(0, 5) === -1, "empty list");
assert(factIndexForStep(1, 5) === 0, "single fact");

// --- deterministic, changes next day, "Another" equals a later day
const today = "2026-11-11";
const a = factForDay(facts, today);
assert(a && a === factForDay(facts, today), "same fact all day");
assert(a !== factForDay(facts, "2026-11-12"), "different next day");
assert(factForDay(facts, today, [], 1) === factForDay(facts, "2026-11-12"), "Another steps forward");

// --- muting
const cat = a.category;
const kept = visibleFacts(facts, [cat]);
assert(kept.every((f) => f.category !== cat), "muted category hidden");
for (let d = 0; d < 400; d += 1) {
  const f = factForDay(facts, today, [cat], d);
  assert(f && f.category !== cat, "muted category never picked");
}
const all = [...new Set(facts.map((f) => f.category))];
assert(visibleFacts(facts, all).length === facts.length, "muting everything mutes nothing");

// --- markdown
const md = factToMarkdown(a, "Fun fact");
assert(md.startsWith("> **Fun fact** "), "quote block");
assert(md.includes(`](${a.source.url})`), "source link");

console.log(`fun fact selftest ok (${facts.length} facts)`);
