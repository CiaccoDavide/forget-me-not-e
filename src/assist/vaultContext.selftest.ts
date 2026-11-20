/**
 * Run: npx vite-node src/assist/vaultContext.selftest.ts
 * Hybrid Assist retrieval: lexical + semantic hits (#110).
 */
import { assembleCorpus } from "../search/corpus";
import type { SearchDoc } from "../search/types";
import { retrieveVaultContext } from "./vaultContext";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const doc = (path: string, body: string): SearchDoc => ({
  path,
  name: path.replace(/\.md$/, ""),
  lines: body.split("\n"),
});
const corpus = assembleCorpus([
  doc("Pets.md", "# Pets\nThe puppy eats twice a day.\nWalk after breakfast."),
  doc("Money.md", "# Money\nPay the tax invoice by Friday."),
]);

const query = "How often should my canine get meals?";

// Lexical alone: no shared words → nothing.
assert(retrieveVaultContext(corpus, query) === null, "lexical finds nothing");

// Semantic hit with no shared keywords brings the note in.
const semantic = [
  { path: "Pets.md", startLine: 1, endLine: 2, score: 0.81, text: "The puppy eats twice a day.\nWalk after breakfast." },
];
const hybrid = retrieveVaultContext(corpus, query, { semanticHits: semantic });
assert(hybrid !== null, "semantic hit retrieved");
assert(hybrid.block.includes("Pets.md:2"), hybrid.block);
assert(hybrid.block.includes("2| The puppy eats twice a day."), hybrid.block);
assert(!hybrid.block.includes("Money.md"), "unrelated note left out");

// Excluded note is dropped from semantic hits too.
assert(
  retrieveVaultContext(corpus, query, { semanticHits: semantic, excludePath: "Pets.md" }) === null,
  "exclude applies to semantic hits",
);

// Lexical and semantic hits on the same lines merge into one snippet, ranked first.
const both = retrieveVaultContext(corpus, "tax invoice", {
  semanticHits: [
    { path: "Pets.md", startLine: 1, endLine: 1, score: 0.4, text: "The puppy eats twice a day." },
    { path: "Money.md", startLine: 1, endLine: 1, score: 0.9, text: "Pay the tax invoice by Friday." },
  ],
});
assert(both !== null, "hybrid result");
assert(both.block.split("### Money.md").length === 2, `one Money snippet:\n${both.block}`);
assert(both.block.indexOf("Money.md") < both.block.indexOf("Pets.md"), "fused rank puts Money first");
assert(both.noteCount === 2, `noteCount ${both.noteCount}`);

// Without semantic hits, behaviour is the lexical one.
const lexical = retrieveVaultContext(corpus, "tax invoice");
assert(lexical !== null && lexical.block.includes("Money.md:1"), "lexical still works");

console.log("vaultContext.selftest: ok");
