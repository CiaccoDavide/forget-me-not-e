/**
 * Android parity matrix (#149): JSON is source of truth; markdown must match
 * the generator output; every MAIN_MODES + CAPABILITY_KEYS id must appear.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CAPABILITY_KEYS } from "./platform";
import { MAIN_MODES } from "./spaces";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const root = process.cwd();
const jsonPath = join(root, "docs/android-parity.json");
const mdPath = join(root, "docs/android-parity.md");

const raw = readFileSync(jsonPath, "utf8");
const data = JSON.parse(raw) as {
  version: number;
  updated: string;
  statuses: Record<string, string>;
  rows: Array<{
    id: string;
    kind: string;
    label: string;
    status: string;
    issue: number | null;
    reason: string;
  }>;
  deviceMatrix: unknown[];
  budgets: unknown[];
  releaseChecklist: string[];
};

assert(data.version === 1, "parity version 1");
assert(typeof data.updated === "string" && data.updated.length > 0, "updated");
assert(Array.isArray(data.rows) && data.rows.length > 0, "rows");
assert(Array.isArray(data.deviceMatrix) && data.deviceMatrix.length > 0, "deviceMatrix");
assert(Array.isArray(data.budgets) && data.budgets.length > 0, "budgets");
assert(
  Array.isArray(data.releaseChecklist) && data.releaseChecklist.length > 0,
  "releaseChecklist",
);

const allowed = new Set(Object.keys(data.statuses ?? {}));
assert(
  allowed.has("same") &&
    allowed.has("adapted") &&
    allowed.has("later") &&
    allowed.has("not"),
  "status keys",
);

const ids = new Set<string>();
for (const row of data.rows) {
  assert(row.id && !ids.has(row.id), `duplicate or empty id ${row.id}`);
  ids.add(row.id);
  assert(allowed.has(row.status), `bad status ${row.status} on ${row.id}`);
  assert(typeof row.label === "string" && row.label.length > 0, `label ${row.id}`);
  assert(typeof row.reason === "string" && row.reason.length > 0, `reason ${row.id}`);
  assert(
    row.issue === null || (typeof row.issue === "number" && row.issue > 0),
    `issue ${row.id}`,
  );
}

for (const mode of MAIN_MODES) {
  assert(ids.has(`mode.${mode}`), `missing mainMode row mode.${mode}`);
}

for (const key of CAPABILITY_KEYS) {
  assert(ids.has(`cap.${key}`), `missing capability row cap.${key}`);
}

assert(existsSync(mdPath), "docs/android-parity.md missing — run generate script");
const before = readFileSync(mdPath, "utf8");
execFileSync("node", ["scripts/generate-android-parity.mjs"], {
  cwd: root,
  encoding: "utf8",
});
const after = readFileSync(mdPath, "utf8");
assert(
  before === after,
  "android-parity.md out of date — run: node scripts/generate-android-parity.mjs",
);
assert(after.includes("# Android ↔ desktop parity"), "md title");
assert(after.includes("## Release checklist"), "md checklist");

console.log("androidParity.selftest.ts: ok");
