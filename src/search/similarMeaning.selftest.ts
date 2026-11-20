/**
 * Run: npx vite-node src/search/similarMeaning.selftest.ts
 * Search "Similar meaning" section (#184).
 */
import { assembleCorpus } from "./corpus";
import { shouldQuerySemantic, similarMeaningHits } from "./similarMeaning";
import type { SearchHit } from "./types";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

// Only plain-language queries go to the semantic index.
assert(shouldQuerySemantic("how to feed my dog"), "plain text");
assert(!shouldQuerySemantic("  ab "), "too short");
assert(!shouldQuerySemantic("#work"), "tag filter");
assert(!shouldQuerySemantic("meeting is:task"), "scope filter");
assert(!shouldQuerySemantic("due:today"), "due filter");
assert(shouldQuerySemantic("ratio 3:2 photos"), "a colon inside words is fine");

const corpus = assembleCorpus([
  { path: "Pets.md", name: "Pets", lines: ["# Pets", "", "The puppy eats twice a day."] },
  { path: "Money.md", name: "Money", lines: ["Pay the tax invoice."] },
  { path: "Garden.md", name: "Garden", lines: ["Water the roses."] },
]);
const exact: SearchHit[] = [
  { path: "Money.md", name: "Money", lineIndex: 0, snippet: "Pay the tax invoice.", score: 10 },
];
const semantic = [
  { path: "Pets.md", startLine: 1, endLine: 2, score: 0.8, text: "\nThe puppy eats twice a day." },
  { path: "Pets.md", startLine: 0, endLine: 0, score: 0.7, text: "# Pets" },
  { path: "Money.md", startLine: 0, endLine: 0, score: 0.75, text: "Pay the tax invoice." },
  { path: "Garden.md", startLine: 0, endLine: 0, score: 0.6, text: "Water the roses." },
];

const out = similarMeaningHits(semantic, exact, corpus);
assert(
  JSON.stringify(out.map((h) => h.path)) === JSON.stringify(["Pets.md", "Garden.md"]),
  `one per note, exact hits excluded, best first: ${JSON.stringify(out)}`,
);
assert(out[0].name === "Pets" && out[0].lineIndex === 2, `jumps to first text line: ${JSON.stringify(out[0])}`);
assert(out[0].snippet === "The puppy eats twice a day.", out[0].snippet);
assert(similarMeaningHits([], exact, corpus).length === 0, "nothing when off");

// Hits from other vaults don't hide local semantic hits of the same path.
const mru: SearchHit[] = [
  { path: "Garden.md", name: "Garden", lineIndex: 0, snippet: "x", score: 1, vaultPath: "/other" },
];
assert(similarMeaningHits(semantic, mru, corpus).some((h) => h.path === "Garden.md"), "other vault hits ignored");

console.log("similarMeaning.selftest: ok");
