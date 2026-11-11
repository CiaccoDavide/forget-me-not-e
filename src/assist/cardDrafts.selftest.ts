/**
 * Run: npx --yes vite-node src/assist/cardDrafts.selftest.ts
 *
 * Assist flashcard drafts (#112): only well-formed, new cards are offered,
 * and inserting them never disturbs the rest of the note.
 */
import { collectCardsFromDocs } from "../cards/parse";
import { CARD_DRAFT_MAX, appendCardsToNote, isUsableDraft, parseCardDrafts } from "./cardDrafts";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const fence = (q: string, a: string, tag = "tmn-card") => ["```" + tag, q, "---", a, "```"].join("\n");

// --- a clean reply
let reply = ["Here are your cards:", "", fence("What is the capital of Italy?", "Rome"), "", fence("Who wrote it?", "Ada")].join("\n");
let drafts = parseCardDrafts(reply);
assert(drafts.length === 2 && drafts[0]!.front === "What is the capital of Italy?" && drafts[1]!.back === "Ada", "fences parsed");

// --- junk is dropped
reply = [
  fence("Good one?", "Yes"),
  "```tmn-card\nno separator here\n```",
  fence("", "empty front"),
  fence("Empty back?", ""),
  fence("Question", "Answer"),
  fence("good one", "duplicate of the first, different case and punctuation"),
  "```tmn-card\nCut off\n---\nby the token limit",
].join("\n\n");
const survivors = parseCardDrafts(reply).map((d) => d.front);
assert(survivors.join("|") === "Good one?", `only the valid card survives (got ${survivors.join("|")})`);

// --- fences with another tag or none still count; other code blocks do not
drafts = parseCardDrafts([fence("A?", "1", ""), fence("B?", "2", "markdown"), "```js\nconsole.log(1)\n```"].join("\n\n"));
assert(drafts.map((d) => d.front).join() === "A?,B?", "untagged fences accepted, plain code ignored");

// --- Q:/A: fallback only when there are no fences
drafts = parseCardDrafts("1. Q: What is 2+2?\nA: 4\n\nQuestion: Colour of the sky?\nAnswer: Blue");
assert(drafts.length === 2 && drafts[0]!.back === "4" && drafts[1]!.front === "Colour of the sky?", "Q/A lines");
assert(parseCardDrafts(`${fence("F?", "B")}\nQ: ignored?\nA: yes`).length === 1, "fences win over Q/A lines");

// --- already in the note, cap, nothing usable
assert(parseCardDrafts(fence("What is the capital of Italy?", "Rome"), ["what is the capital of italy"]).length === 0, "existing fronts skipped");
const many = Array.from({ length: 20 }, (_, i) => fence(`Q${i}?`, `A${i}`)).join("\n");
assert(parseCardDrafts(many).length === CARD_DRAFT_MAX, "capped");
assert(parseCardDrafts("Sorry, I cannot help with that.").length === 0, "no cards → empty list");
assert(parseCardDrafts(fence("x".repeat(400), "too long")).length === 0, "overlong front dropped");

// --- edited drafts
assert(isUsableDraft({ front: "Q", back: "A" }) && !isUsableDraft({ front: " ", back: "A" }) && !isUsableDraft({ front: "Q", back: "" }), "blank sides rejected");
assert(!isUsableDraft({ front: "a\n---\nb", back: "A" }) && !isUsableDraft({ front: "Q", back: "```" }), "would break the fence");

// --- inserting
const cards = [{ front: "Q1", back: "A1" }, { front: "Q2", back: "A2" }];
let doc = "# Note\n\nSome text.\n";
let out = appendCardsToNote(doc, cards, "Flashcards");
assert(out.startsWith("# Note\n\nSome text.\n\n## Flashcards\n\n```tmn-card\nQ1\n---\nA1\n```\n\n```tmn-card\nQ2"), "heading created at the end");
assert(out.endsWith("```\n"), "ends with a newline");
assert(collectCardsFromDocs([{ path: "n.md", body: out }]).length === 2, "inserted cards are real cards");

// existing section in the middle: appended at its end, before the next heading
doc = ["# Note", "", "## Flashcards", "", fence("Old?", "Yes"), "", "## Later", "", "tail"].join("\n");
out = appendCardsToNote(doc, [cards[0]!], "flashcards");
const iOld = out.indexOf("Old?");
const iNew = out.indexOf("Q1");
const iLater = out.indexOf("## Later");
assert(iOld < iNew && iNew < iLater, "appended inside the existing section");
assert(out.split("## Flashcards").length === 2, "no second heading");
assert(out.endsWith("## Later\n\ntail"), "text after the section is untouched");
assert(out.startsWith("# Note\n\n## Flashcards\n\n```tmn-card\nOld?"), "text before is untouched");
assert(collectCardsFromDocs([{ path: "n.md", body: out }]).length === 2, "both cards parse");

// a deeper "### Flashcards" is not the section; an empty note works; nothing to add is a no-op
out = appendCardsToNote("### Flashcards\n\nx", [cards[0]!], "Flashcards");
assert(out.includes("\n\n## Flashcards\n\n"), "level-3 heading is not reused");
assert(appendCardsToNote("", [cards[0]!], "Flashcards").startsWith("## Flashcards\n\n```tmn-card"), "empty note");
assert(appendCardsToNote(doc, [], "Flashcards") === doc && appendCardsToNote(doc, [{ front: "", back: "x" }], "Flashcards") === doc, "nothing usable → unchanged");

console.log("card drafts selftest ok");
