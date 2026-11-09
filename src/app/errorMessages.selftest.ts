/**
 * Run: npx vite-node src/app/errorMessages.selftest.ts
 * Raw backend errors → localized, user-facing text (#58).
 */
import { friendlyError } from "./errorMessages";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const t = (key: string) => `<${key}>`;

const cases: Array<[string, string | null]> = [
  ["git not found on PATH. Install Git and retry.", "errors.gitMissing"],
  ["git timed out after 600s", "errors.timedOut"],
  ["Permission denied (os error 13)", "errors.permissionDenied"],
  ["No such file or directory (os error 2)", "errors.notFound"],
  ["No space left on device (os error 28)", "errors.diskFull"],
  ["error sending request for url (https://api.github.com/): dns error", "errors.offline"],
  ["Some brand new failure", null],
];
for (const [raw, key] of cases) {
  const out = friendlyError(raw, t);
  if (key) {
    assert(out.message === `<${key}>`, `${raw} → ${out.message}`);
    assert(out.details === raw, "raw text kept as details");
  } else {
    assert(out.message === raw && out.details === null, "unknown errors pass through unchanged");
  }
}
console.log("errorMessages.selftest: ok");
