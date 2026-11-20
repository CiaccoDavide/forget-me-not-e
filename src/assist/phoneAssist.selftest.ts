/**
 * Run: npx vite-node src/assist/phoneAssist.selftest.ts
 * Assist phone tier on Android (#148): budgets and Retry after a stop.
 */
import { assistBudgets, retryHistory } from "./phoneAssist";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

// Budgets: phones send a much smaller prompt (ADR-0013).
const desk = assistBudgets("macos");
const phone = assistBudgets("android");
assert(desk.vaultChars === 3000 && desk.profileChars === 2000, JSON.stringify(desk));
assert(phone.vaultChars === 800 && phone.profileChars === 600, JSON.stringify(phone));
assert(assistBudgets("unknown").vaultChars === 3000, "unknown platform → desktop");

// Retry after the app went to the background mid-reply: drop the partial.
const msgs = [
  { role: "user" as const, content: "hi" },
  { role: "assistant" as const, content: "Hello" },
  { role: "user" as const, content: "summarise my garden notes" },
  { role: "assistant" as const, content: "Tomatoes need wa", stopped: true },
];
const h = retryHistory(msgs);
assert(h !== null && h.length === 3, JSON.stringify(h));
assert(h[2].content === "summarise my garden notes", "ends with the user turn");
assert(h.every((m) => !("stopped" in m)), "only role + content sent");

// Last message is the user's (no reply arrived at all): retry as is.
assert(retryHistory(msgs.slice(0, 3))?.length === 3, "interrupted before any token");

// A finished reply or an error message isn't retried; errors are skipped.
assert(retryHistory(msgs.slice(0, 2)) === null, "complete reply → nothing to retry");
const withError = [
  { role: "user" as const, content: "q" },
  { role: "assistant" as const, content: "boom", error: true },
];
assert(retryHistory(withError)?.length === 1, "error reply dropped, user turn retried");
assert(retryHistory([]) === null, "empty");

console.log("phoneAssist.selftest: ok");
