/**
 * Run: npx --yes vite-node src/i18n/locales.selftest.ts
 *
 * Locale parity (#35): every key in en.json exists in every other locale,
 * with the same {{placeholders}}. Plural variants (_one, _other, …) count as
 * one key, since languages need different sets of plural forms.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = join(__dirname, "../../locales");
const PLURAL = /_(zero|one|two|few|many|other)$/;

function leaves(obj: unknown, prefix = "", out = new Map<string, string>()): Map<string, string> {
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object") leaves(v, key, out);
    else out.set(key, String(v));
  }
  return out;
}

/** base key → placeholders seen across its variants */
function keyset(file: string): Map<string, Set<string>> {
  const m = new Map<string, Set<string>>();
  for (const [key, val] of leaves(JSON.parse(readFileSync(join(dir, file), "utf8")))) {
    const base = key.replace(PLURAL, "");
    const ph = m.get(base) ?? new Set<string>();
    for (const p of val.match(/\{\{\s*\w+\s*\}\}/g) ?? []) ph.add(p.replace(/\s/g, ""));
    m.set(base, ph);
  }
  return m;
}

const en = keyset("en.json");
const problems: string[] = [];
const files = readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "en.json");
if (files.length !== 11) problems.push(`expected 11 non-English locales, found ${files.length}`);

for (const file of files) {
  const loc = keyset(file);
  const missing = [...en.keys()].filter((k) => !loc.has(k));
  if (missing.length) problems.push(`${file}: ${missing.length} missing keys: ${missing.slice(0, 10).join(", ")}${missing.length > 10 ? ", …" : ""}`);
  for (const [k, ph] of en) {
    const got = loc.get(k);
    if (!got) continue;
    const lost = [...ph].filter((p) => !got.has(p));
    if (lost.length) problems.push(`${file}: ${k} lost placeholder ${lost.join(", ")}`);
  }
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`locales: ${files.length} locales match ${en.size} English keys`);
