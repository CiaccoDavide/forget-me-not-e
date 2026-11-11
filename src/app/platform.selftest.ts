import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { CAPABILITY_UI } from "./capabilityUi";
import {
  CAPABILITY_KEYS,
  DESKTOP_CAPABILITIES,
  FORM_BREAKPOINTS,
  detectFormFactor,
  getCapabilities,
  hasCapability,
  type CapabilityKey,
} from "./platform";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

assert(CAPABILITY_KEYS.length >= 18, "expected full capability key list");
for (const key of CAPABILITY_KEYS) {
  assert(key in DESKTOP_CAPABILITIES, `desktop defaults missing ${key}`);
  assert(key in CAPABILITY_UI, `capabilityUi missing ${key}`);
  assert(
    typeof DESKTOP_CAPABILITIES[key as CapabilityKey] === "boolean",
    `desktop ${key} must be boolean`,
  );
}

assert(DESKTOP_CAPABILITIES.tray, "desktop tray on");
assert(DESKTOP_CAPABILITIES.assist, "desktop assist on");
assert(DESKTOP_CAPABILITIES.folderPicker, "desktop folderPicker on");
assert(!DESKTOP_CAPABILITIES.shareTarget, "desktop shareTarget off");

assert(hasCapability("tray") === getCapabilities().tray, "hasCapability mirrors store");

assert(FORM_BREAKPOINTS.phone === 600, "phone breakpoint 600");
assert(FORM_BREAKPOINTS.tablet === 1000, "tablet breakpoint 1000");

const ff = detectFormFactor();
assert(
  ff === "desktop" || ff === "tablet" || ff === "phone",
  `unexpected formFactor ${ff}`,
);

/** Every capability key must appear somewhere under src/ (not only this file). */
const root = join(process.cwd(), "src");
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name) && !name.endsWith(".selftest.ts")) out.push(p);
  }
  return out;
}
const files = walk(root);
const blob = files.map((f) => readFileSync(f, "utf8")).join("\n");
for (const key of CAPABILITY_KEYS) {
  assert(
    blob.includes(`"${key}"`) ||
      blob.includes(`'${key}'`) ||
      blob.includes(`\`${key}\``) ||
      blob.includes(`hasCapability("${key}`) ||
      blob.includes(`useCapability("${key}`) ||
      blob.includes(`name="${key}"`) ||
      blob.includes(`capability: "${key}"`),
    `capability key ${key} is never referenced outside defaults`,
  );
}

/** No ad-hoc Android OS string checks outside platform.ts (#137). */
const offenders: string[] = [];
for (const f of files) {
  if (f.endsWith(`${join("app", "platform.ts")}`)) continue;
  const text = readFileSync(f, "utf8");
  if (/dataset\.os\s*===\s*["']android["']/.test(text) || /os\s*===\s*["']android["']/.test(text)) {
    offenders.push(f);
  }
}
assert(offenders.length === 0, `ad-hoc android checks: ${offenders.join(", ")}`);

console.log("platform.selftest.ts: ok");
