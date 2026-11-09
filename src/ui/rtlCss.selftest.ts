/**
 * Run: npx vite-node src/ui/rtlCss.selftest.ts
 * RTL guard (#64): box spacing/borders/alignment use logical properties so
 * the Arabic layout mirrors. Absolute `left`/`right` positions are allowed.
 */
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const files = execFileSync("git", ["ls-files", "src/*.css", "src/**/*.css"], { encoding: "utf8" })
  .split("\n")
  .filter(Boolean);
const physical = /^\s*(margin|padding|border)-(left|right)(-[a-z]+)?\s*:|text-align:\s*(left|right)\b/;
const offenders: string[] = [];
for (const f of files) {
  const lines = readFileSync(f, "utf8").split("\n");
  let rtlBlock = false;
  lines.forEach((line, i) => {
    if (line.includes('[dir="rtl"]')) rtlBlock = true;
    if (line.includes("}")) rtlBlock = false;
    if (!rtlBlock && physical.test(line)) offenders.push(`${f}:${i + 1}: ${line.trim()}`);
  });
}
assert(files.length > 0, "no css files found");
assert(offenders.length === 0, `physical properties:\n${offenders.join("\n")}`);
console.log(`rtlCss.selftest: ok (${files.length} files)`);
