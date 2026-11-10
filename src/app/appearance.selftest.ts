/**
 * Run: npx vite-node src/app/appearance.selftest.ts
 */
import {
  APP_THEMES,
  THEME_PRESETS,
  normalizeTheme,
  themeBootBg,
  themeMode,
} from "./appearance";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

assert(APP_THEMES.length >= 12, `expected ≥12 themes, got ${APP_THEMES.length}`);
assert(
  APP_THEMES.length === THEME_PRESETS.length,
  "APP_THEMES and THEME_PRESETS length mismatch",
);
assert(
  new Set(APP_THEMES).size === APP_THEMES.length,
  "duplicate theme ids",
);
for (const p of THEME_PRESETS) {
  assert((APP_THEMES as readonly string[]).includes(p.id), `missing id ${p.id}`);
  assert(p.swatch[0].startsWith("#") && p.swatch[1].startsWith("#"), `swatch ${p.id}`);
  assert(themeBootBg(p.id) === p.swatch[0], `boot bg ${p.id}`);
  assert(themeMode(p.id) === p.mode, `mode ${p.id}`);
  assert(normalizeTheme(p.id) === p.id, `normalize ${p.id}`);
}
assert(normalizeTheme("nope") === "dark", "unknown → dark");
assert(normalizeTheme(null) === "dark", "null → dark");

console.log(`appearance.selftest: ok (${APP_THEMES.length} themes)`);
