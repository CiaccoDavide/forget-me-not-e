#!/usr/bin/env node
// Run every *.selftest.ts with vite-node; exit non-zero if any fails (#55).
import { execFileSync, spawnSync } from "node:child_process";

const files = execFileSync("git", ["ls-files", "*.selftest.ts"], { encoding: "utf8" })
  .split("\n")
  .filter(Boolean);
let failed = 0;
for (const file of files) {
  const res = spawnSync("npx", ["vite-node", file], { encoding: "utf8" });
  const out = `${res.stdout}${res.stderr}`.trim();
  if (res.status === 0) {
    console.log(`ok   ${file}`);
  } else {
    failed += 1;
    console.log(`FAIL ${file}\n${out}\n`);
  }
}
console.log(`\n${files.length - failed}/${files.length} selftests passed`);
process.exit(failed ? 1 : 0);
