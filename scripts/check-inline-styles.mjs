#!/usr/bin/env node
/**
 * Ratchet for #128: fail CI if style={{…}} usage under src/ grows.
 * Dynamic values are still allowed; later laps should drive the count down
 * toward the issue’s ~30 target by migrating static spacing to tokens/classes.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** Current baseline after #171 static→class migration; lower when panels shed static styles. */
const MAX_INLINE_STYLES = 27;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "dist" || name === "gen") continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (p.endsWith(".tsx")) out.push(p);
  }
  return out;
}

let total = 0;
for (const file of walk("src")) {
  const text = readFileSync(file, "utf8");
  const matches = text.match(/style=\{\{/g);
  if (matches) total += matches.length;
}

if (total > MAX_INLINE_STYLES) {
  console.error(
    `inline style={{ }} count ${total} exceeds ratchet ${MAX_INLINE_STYLES} (#128). Prefer layout tokens / classes for static spacing.`,
  );
  process.exit(1);
}

console.log(`inline styles: ${total} / ${MAX_INLINE_STYLES} (#128 ratchet)`);
