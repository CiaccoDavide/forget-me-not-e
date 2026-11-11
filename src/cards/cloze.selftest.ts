/**
 * Run: npx --yes vite-node src/cards/cloze.selftest.ts
 *
 * Flashcards (#111): cloze and reversed fences, ids that survive inserting
 * a card above, progress migration, review log stats and undo.
 */
import {
  collectCardsFromDocs,
  expandTmnCardFences,
  legacyCardId,
  parseCardFence,
  splitCardBlocks,
} from "./parse";
import {
  dueForecast,
  effectiveReviews,
  newCardsToday,
  normalizeReviewLog,
  pickDueCards,
  retention,
  streakDays,
  type ReviewLogEntry,
} from "./reviewStats";
import { gradeCard, migrateSrsIds, normalizeSrsFile, similarity, type SrsStateFile } from "./srs";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const fence = (body: string) => ["```tmn-card", body, "```"].join("\n");

// --- parsing
const f = parseCardFence("Q\n---\nA");
assert(f?.kind === "basic" && f.cards.length === 1 && f.cards[0]!.variant === "", "basic");
const rv = parseCardFence("reverse: true\ncasa\n---\nhouse");
assert(rv?.kind === "reverse" && rv.cards.length === 2, "reverse makes two cards");
const back = rv.cards[1] as { front: string; back: string; variant: string };
assert(back.front === "house" && back.back === "casa" && back.variant === "r", "second asks back → front");
assert(parseCardFence("Reverse: TRUE\nQ\n---\n")?.cards.length === 1, "no reverse card without a back");
const cz = parseCardFence("The capital of {{Italy}} is {{Rome::city}}.");
assert(cz?.kind === "cloze" && cz.cards.length === 2, "one card per deletion");
const [gap0, gap1] = cz.cards as [{ front: string; back: string; variant: string }, { front: string; back: string; variant: string }];
assert(gap0.front === "The capital of […] is Rome." && gap0.variant === "c0", "first gap");
assert(gap1.front === "The capital of Italy is [city]." && gap1.variant === "c1", "second gap shows its hint");
assert(cz.cards.every((c) => c.back === "The capital of Italy is Rome."), "back is the full sentence");
assert(parseCardFence("no separator and no gaps") === null, "still invalid");
assert(parseCardFence("{{}} empty") === null, "empty braces are not a deletion");
// A separator wins: braces in a normal card are just text.
assert(parseCardFence("What is {{x}}?\n---\nA variable")?.kind === "basic", "separator wins");

// --- preview segment and export
const seg = splitCardBlocks(fence("{{Rome}} is in {{Italy::country}}"))[0];
assert(seg?.type === "card" && seg.kind === "cloze" && seg.front === "[…] is in [country]" && seg.back === "Rome is in Italy", "cloze preview hides every gap");
assert(expandTmnCardFences(fence("{{Rome}} is in Italy")).includes("**Rome** is in Italy"), "cloze export bolds answers");
assert(expandTmnCardFences(fence("reverse: true\nQ\n---\nA")).includes("also asked in reverse"), "reverse export");
assert(expandTmnCardFences(fence("Q\n---\nA")).includes("**Front**\n\nQ\n\n**Back**\n\nA"), "basic export unchanged");

// --- ids do not depend on position
const deck = (bodies: string[]) => [{ path: "Deck.md", body: bodies.map(fence).join("\n\n") }];
const before = collectCardsFromDocs(deck(["One\n---\n1", "Two\n---\n2"]));
const after = collectCardsFromDocs(deck(["Zero\n---\n0", "One\n---\n1", "Two\n---\n2"]));
const idOf = (cards: typeof before, front: string) => cards.find((c) => c.front === front)!.id;
assert(idOf(before, "One") === idOf(after, "One") && idOf(before, "Two") === idOf(after, "Two"), "inserting a card above keeps ids");
assert(before[0]!.legacyId === legacyCardId("Deck.md", 0, "One"), "legacy id kept for migration");
const dup = collectCardsFromDocs(deck(["Same\n---\n1", "Same\n---\n2"]));
assert(dup[0]!.id !== dup[1]!.id, "identical fronts in one note stay distinct");
assert(collectCardsFromDocs([{ path: "Other.md", body: fence("One\n---\n1") }])[0]!.id !== idOf(before, "One"), "ids are per note");
const mixed = collectCardsFromDocs(deck(["reverse: true\na\n---\nb", "x {{y}} {{z}}"]));
assert(mixed.length === 4 && new Set(mixed.map((c) => c.id)).size === 4 && mixed[1]!.legacyId === null, "reverse and cloze cards get their own ids");

// --- migration from position-based ids
const now = 1_700_000_000_000;
const graded = gradeCard(undefined, "good", now);
const old: SrsStateFile = normalizeSrsFile({
  version: 1,
  cards: { [legacyCardId("Deck.md", 0, "One")]: graded, [legacyCardId("Deck.md", 1, "Two")]: graded },
});
// Upgrading: the notes are as they were when graded, so the old ids match.
let m = migrateSrsIds(old, before);
assert(m.changed && m.file.cards[idOf(before, "One")]?.repetitions === 1 && m.file.cards[idOf(before, "Two")], "old progress follows the cards");
assert(!m.file.cards[legacyCardId("Deck.md", 0, "One")], "old key removed");
assert(m.file.cards[idOf(before, "One")]!.front === "One" && m.file.cards[idOf(before, "One")]!.note === "Deck.md", "identity recorded");
assert(!migrateSrsIds(m.file, before).changed, "migration is idempotent");
// Then a card is inserted above: nothing moves, the new card is new.
const later = migrateSrsIds(m.file, after);
assert(!later.changed && later.file.cards[idOf(after, "One")]?.repetitions === 1, "progress survives an insert above");
assert(!later.file.cards[idOf(after, "Zero")], "new card has no state");

// --- a typo fix keeps progress; a different card does not inherit it
const typo = collectCardsFromDocs(deck(["Zero\n---\n0", "What is the captial of Italy?\n---\nRome"]));
const start = migrateSrsIds(
  normalizeSrsFile({ cards: { [typo[1]!.id]: { ...graded, note: "Deck.md", front: typo[1]!.front } } }),
  typo,
).file;
const fixed = collectCardsFromDocs(deck(["Zero\n---\n0", "What is the capital of Italy?\n---\nRome"]));
m = migrateSrsIds(start, fixed);
assert(m.changed && m.file.cards[fixed[1]!.id]?.repetitions === 1 && Object.keys(m.file.cards).length === 1, "edited front keeps its state");
const replaced = collectCardsFromDocs(deck(["Zero\n---\n0", "Something else entirely\n---\nx"]));
assert(!migrateSrsIds(start, replaced).changed, "an unrelated front starts fresh");
assert(similarity("abc", "abc") === 1 && similarity("abc", "xyz") === 0 && similarity("", "a") === 0, "similarity bounds");

// --- normalize keeps the new fields
const n = normalizeSrsFile({ version: 1, newPerDay: 5, cards: { a: { ...graded, note: "N.md", front: "F" } } });
assert(n.version === 2 && n.newPerDay === 5 && n.cards.a!.note === "N.md", "v1 file upgrades and keeps fields");
assert(normalizeSrsFile({ newPerDay: -3, cards: {} }).newPerDay === undefined, "bad cap dropped");
assert(gradeCard(n.cards.a, "good", now).front === "F", "grading keeps identity");

// --- review log, undo, stats
const DAY = 86_400_000;
const at = new Date(2026, 5, 15, 12).getTime();
const log: ReviewLogEntry[] = normalizeReviewLog([
  { ts: at - 3 * DAY, cardId: "a", grade: "good", isNew: true },
  { ts: at - 2 * DAY, cardId: "a", grade: "again" },
  { ts: at - DAY, cardId: "b", grade: "good", isNew: true },
  { ts: at - 1000, cardId: "c", grade: "again", isNew: true },
  { ts: at - 500, cardId: "c", undo: true },
  { ts: at - 100, cardId: "c", grade: "easy", isNew: true },
  { nonsense: true },
  { ts: "x", cardId: "z", grade: "good" },
]);
assert(log.length === 6, "bad lines dropped");
const eff = effectiveReviews(log);
assert(eff.length === 4 && eff[3]!.grade === "easy", "undo removes the latest grade of that card");
const r = retention(eff, at);
assert(r.total === 4 && r.passed === 3 && r.pct === 75, "retention");
assert(retention([], at).pct === null, "no reviews → no percentage");
assert(streakDays(eff, at) === 4, "four days in a row");
assert(streakDays(eff.slice(0, 3), at) === 3, "streak may end yesterday");
assert(streakDays(eff.slice(0, 2), at) === 0, "a gap breaks it");
assert(newCardsToday(eff, at) === 1, "new cards today (the undone one is not counted twice)");

const cards = [
  { id: "a", notePath: "A.md" },
  { id: "b", notePath: "A.md" },
  { id: "n1", notePath: "B.md" },
  { id: "n2", notePath: "B.md" },
  { id: "n3", notePath: "B.md" },
];
const srs: SrsStateFile = normalizeSrsFile({
  cards: {
    a: { ease: 2.5, intervalDays: 1, repetitions: 1, dueMs: at - DAY },
    b: { ease: 2.5, intervalDays: 6, repetitions: 2, dueMs: at + 3 * DAY },
  },
});
const forecast = dueForecast(cards, srs, at, 7);
assert(forecast[0] === 4 && forecast[3] === 1 && forecast.reduce((x, y) => x + y) === 5, "forecast: overdue + new today, b in 3 days");
assert(pickDueCards(cards, srs, at).map((c) => c.id).join() === "a,n1,n2,n3", "no cap");
const capped = { ...srs, newPerDay: 2 };
assert(pickDueCards(cards, capped, at).map((c) => c.id).join() === "a,n1,n2", "cap limits new cards");
assert(pickDueCards(cards, capped, at, { newDoneToday: 1 }).map((c) => c.id).join() === "a,n1", "allowance shrinks as new cards are done");
assert(pickDueCards(cards, capped, at, { newDoneToday: 9 }).map((c) => c.id).join() === "a", "cap reached: only due reviews");
assert(pickDueCards(cards, srs, at, { scopePath: "B.md" }).map((c) => c.id).join() === "n1,n2,n3", "scope to one note");

console.log("cloze / review selftest ok");
