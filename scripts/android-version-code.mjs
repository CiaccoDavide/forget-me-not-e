#!/usr/bin/env node
/** Print Android versionCode for the current package.json version (#150). */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const m = /^(\d+)\.(\d+)\.(\d+)/.exec(version);
if (!m) {
  console.error(`Invalid version: ${version}`);
  process.exit(1);
}
const code = Number(m[1]) * 1_000_000 + Number(m[2]) * 1_000 + Number(m[3]);
if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ version, versionCode: code, applicationId: "com.davidecondense.forgetmenote" }));
} else {
  console.log(String(code));
}
