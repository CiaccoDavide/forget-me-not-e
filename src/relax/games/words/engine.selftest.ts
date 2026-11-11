/**
 * Run: npx --yes vite-node src/relax/games/words/engine.selftest.ts
 *
 * Letterbloom (#131): duplicate-letter marking, hard mode, the daily word,
 * and the shipped word lists.
 */
import { readFileSync } from "node:fs";
import {
  MAX_GUESSES,
  dailyAnswer,
  evaluateGuess,
  hardModeProblem,
  isAllowed,
  isOver,
  isWin,
  letterStates,
  normalizeGuess,
} from "./engine";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const code = (answer: string, guess: string) =>
  evaluateGuess(answer, guess)
    .map((m) => (m === "correct" ? "C" : m === "present" ? "P" : "-"))
    .join("");

// --- marking, including repeated letters
const table: Array<[string, string, string]> = [
  ["apple", "apple", "CCCCC"],
  ["apple", "zzzzz", "-----"],
  ["apple", "pearl", "PPP-P"],
  ["apple", "paper", "PPCP-"],
  ["abbey", "babes", "PPCC-"],
  ["abbey", "bobby", "P-C-C"], // only two b's in the answer: third b is absent
  ["robot", "floor", "--PCP"],
  ["sheep", "eerie", "PP---"], // two e's available, third absent
  ["crane", "eerie", "--P-C"], // the exact-match e uses up the only e
  ["level", "lever", "CCCC-"],
];
for (const [answer, guess, want] of table) {
  assert(code(answer, guess) === want, `${answer}/${guess}: got ${code(answer, guess)}, want ${want}`);
}

// --- keyboard states keep the best mark
const ks = letterStates("apple", ["pearl", "ample"]);
assert(ks.p === "correct" && ks.a === "correct" && ks.r === "absent" && ks.m === "absent", "letter states");
assert(letterStates("apple", ["pearl"]).p === "present", "present before correct");

// --- hard mode
assert(hardModeProblem("apple", [], "zzzzz") === null, "no hints yet");
const pos = hardModeProblem("apple", ["ample"], "bmple");
assert(pos?.kind === "position" && pos.letter === "a" && pos.index === 0, "must keep correct letters in place");
const miss = hardModeProblem("apple", ["pearl"], "stone");
assert(miss?.kind === "missing", "must reuse present letters");
assert(hardModeProblem("apple", ["pearl"], "apple") === null, "valid hard-mode guess");
assert(hardModeProblem("abbey", ["babes"], "abbot")?.kind === "position", "e must stay in fourth place");
// babes vs abbey reveals two b's (one placed, one elsewhere): one b is not enough.
assert(hardModeProblem("abbey", ["babes"], "cubed")?.kind === "missing", "revealed letter count must be met");
assert(hardModeProblem("apple", ["pearl"], "plead") === null, "all revealed letters reused");

// --- end of game
assert(isWin("apple", ["pearl", "apple"]) && isOver("apple", ["pearl", "apple"]), "win");
assert(!isOver("apple", ["pearl"]), "not over");
assert(isOver("apple", Array(MAX_GUESSES).fill("pearl")) && !isWin("apple", Array(MAX_GUESSES).fill("pearl")), "loss");
assert(normalizeGuess(" Ap-pLe9s ") === "apple", "normalize");

// --- shipped lists
const answers = JSON.parse(readFileSync("src/relax/games/words/data/answers.en.json", "utf8")) as string[];
const allowed = JSON.parse(readFileSync("src/relax/games/words/data/allowed.en.json", "utf8")) as string;
assert(answers.length >= 365, "at least a year of daily words");
assert(new Set(answers).size === answers.length, "answers unique");
assert(allowed.length % 5 === 0 && /^[a-z]+$/.test(allowed), "allowed list is packed a–z words");
for (let i = 5; i < allowed.length; i += 5) {
  assert(allowed.slice(i - 5, i) < allowed.slice(i, i + 5), "allowed list sorted and unique");
}
for (const w of answers) {
  assert(/^[a-z]{5}$/.test(w), `bad answer ${w}`);
  assert(isAllowed(allowed, w), `answer ${w} missing from allowed list`);
}
assert(isAllowed(allowed, "trees") && isAllowed(allowed, "liked"), "common inflections accepted");
assert(!isAllowed(allowed, "zzzzz") && !isAllowed(allowed, "app"), "non-words rejected");

// --- daily word: deterministic, varies, no repeat within a cycle
assert(dailyAnswer(answers, "2026-11-11") === dailyAnswer(answers, "2026-11-11"), "deterministic");
const seen = new Set<string>();
const start = Date.UTC(2026, 0, 1);
// Align to a cycle boundary so the window is exactly one permutation.
const day0 = Math.ceil(start / 86_400_000 / answers.length) * answers.length;
for (let d = 0; d < answers.length; d += 1) {
  const key = new Date((day0 + d) * 86_400_000).toISOString().slice(0, 10);
  const w = dailyAnswer(answers, key);
  assert(!seen.has(w), `daily word ${w} repeated inside a cycle`);
  seen.add(w);
}
assert(seen.size === answers.length, "a cycle uses every answer");

console.log(`words engine selftest ok (${answers.length} answers, ${allowed.length / 5} allowed)`);
