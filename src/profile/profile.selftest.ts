/**
 * Run: npx vite-node src/profile/profile.selftest.ts
 * User profile (#78): markdown round trip, prompt block, news scoring, learning.
 */
import {
  EMPTY_PROFILE,
  parseProfile,
  profilePromptBlock,
  recordSignal,
  scoreNewsItem,
  serializeProfile,
  suggestInterests,
} from "./profile";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const md = `# Profile

## About me
Product engineer in Milan.

## Interests
- local-first software
- Rust

## Follow
- AI

## Mute
- football

## Tone & language
Short answers, in Italian.
`;
const p = parseProfile(md);
assert(p.about === "Product engineer in Milan.", p.about);
assert(p.interests.join("|") === "local-first software|Rust", p.interests.join("|"));
assert(p.follow[0] === "AI" && p.mute[0] === "football", "lists");
assert(p.tone === "Short answers, in Italian.", p.tone);
assert(JSON.stringify(parseProfile(serializeProfile(p))) === JSON.stringify(p), "round trip");
assert(JSON.stringify(parseProfile("")) === JSON.stringify(EMPTY_PROFILE), "empty");
assert(parseProfile("free text without headings").about === "free text without headings", "unstructured text kept");

const block = profilePromptBlock(p, 2000);
assert(block.startsWith("### About the user") && block.includes("Rust") && block.includes("Italian"), block);
assert(profilePromptBlock(EMPTY_PROFILE, 2000) === "", "no block for empty profile");
assert(profilePromptBlock({ ...p, about: "x".repeat(5000) }, 300).length <= 300, "capped");

const item = (title: string, summary = "") => ({ title, summary, feedTitle: "X", topic: "" });
assert(scoreNewsItem(p, item("New Rust release")) > scoreNewsItem(p, item("Weather today")), "interest boosts");
assert(scoreNewsItem(p, item("AI model launches")) > 0, "follow boosts");
assert(scoreNewsItem(p, item("Football: derby tonight")) === -Infinity, "mute hides");
assert(scoreNewsItem(p, item("rustic recipes")) === 0, "whole words only");

let signals = {};
for (const title of ["Quantum computing breakthrough", "Quantum chips", "New quantum sensor", "The weather"]) {
  signals = recordSignal(signals, title);
}
const sug = suggestInterests(p, signals, 3);
assert(sug.includes("quantum"), `suggests repeated keyword: ${sug}`);
assert(!sug.includes("the") && !sug.includes("new"), "stopwords skipped");
assert(!suggestInterests({ ...p, interests: ["Quantum"] }, signals, 3).includes("quantum"), "already an interest");
assert(!suggestInterests({ ...p, dismissed: ["quantum"] }, signals, 3).includes("quantum"), "dismissed stays dismissed");
console.log("profile.selftest: ok");
