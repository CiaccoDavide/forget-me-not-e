/**
 * Run: npx --yes vite-node src/cards/cards.selftest.ts
 */
import {
  cardId,
  collectCardsFromDocs,
  expandTmnCardFences,
  parseCardBody,
  splitCardBlocks,
} from "./parse";
import { defaultCardState, gradeCard, isDue } from "./srs";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

assert(parseCardBody("Front\n---\nBack")?.front === "Front", "parse front");
assert(parseCardBody("Front\n---\nBack")?.back === "Back", "parse back");
assert(parseCardBody("only front") === null, "no sep");
assert(parseCardBody("---\nBack") === null, "empty front");

const multi = parseCardBody("Line1\n\nLine2\n---\nAns\n\nMore");
assert(multi?.front.includes("Line2"), "multiline front");
assert(multi?.back.includes("More"), "multiline back");

const segs = splitCardBlocks(
  ["# N", "", "```tmn-card", "Q", "---", "A", "```", "", "tail"].join("\n"),
);
assert(segs.length === 3, `segs ${segs.length}`);
assert(segs[1]?.type === "card" && segs[1].front === "Q", "card seg");

const id1 = cardId("a.md", 0, "Front");
const id2 = cardId("a.md", 0, "Front");
const id3 = cardId("a.md", 0, "Other");
assert(id1 === id2, "stable id");
assert(id1 !== id3, "front changes id");

const cards = collectCardsFromDocs([
  {
    path: "Deck.md",
    body: ["```tmn-card", "One", "---", "1", "```", "", "```tmn-card", "Two", "---", "2", "```"].join(
      "\n",
    ),
  },
]);
assert(cards.length === 2, "collect 2");
assert(cards[0]?.notePath === "Deck.md", "path");

const expanded = expandTmnCardFences("```tmn-card\nQ\n---\nA\n```");
assert(expanded.includes("**Front**") && expanded.includes("Q"), "export");
assert(!expanded.includes("```tmn-card"), "fence gone");

const now = 1_700_000_000_000;
assert(isDue(undefined, now), "new due");
const again = gradeCard(defaultCardState(now), "again", now);
assert(again.repetitions === 0, "again reset");
assert(again.dueMs > now && again.dueMs < now + DAYish(), "again soon");

const good0 = gradeCard(defaultCardState(now), "good", now);
assert(good0.intervalDays === 1 && good0.repetitions === 1, "good first");
const good1 = gradeCard(good0, "good", now);
assert(good1.intervalDays === 6, "good second");
const good2 = gradeCard(good1, "good", now);
assert(good2.intervalDays >= 6, "good third grows");
assert(!isDue(good2, now), "not due immediately after good");

const easy = gradeCard(defaultCardState(now), "easy", now);
assert(easy.ease > 2.5, "easy boosts ease");

console.log("cards.selftest: ok");

function DAYish(): number {
  return 86_400_000;
}
