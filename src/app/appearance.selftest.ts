/**
 * Run: npx vite-node src/app/appearance.selftest.ts
 */
import {
  APP_THEMES,
  THEME_PRESETS,
  normalizeTheme,
  normalizeThemePolicy,
  parseScheduleHm,
  resolveActiveTheme,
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

assert(normalizeThemePolicy("system") === "system", "policy system");
assert(normalizeThemePolicy("x") === "fixed", "policy default");
assert(parseScheduleHm("7:30") === 7 * 60 + 30, "parse hm");
assert(parseScheduleHm("25:00") === null, "bad hm");

const base = {
  theme: "dark" as const,
  lightTheme: "light" as const,
  darkTheme: "midnight" as const,
  scheduleLightAt: 7 * 60,
  scheduleDarkAt: 19 * 60,
};
assert(
  resolveActiveTheme({ ...base, policy: "fixed", prefersDark: true, nowMinutes: 12 * 60 }) === "dark",
  "fixed",
);
assert(
  resolveActiveTheme({ ...base, policy: "system", prefersDark: true, nowMinutes: 12 * 60 }) === "midnight",
  "system dark",
);
assert(
  resolveActiveTheme({ ...base, policy: "system", prefersDark: false, nowMinutes: 12 * 60 }) === "light",
  "system light",
);
assert(
  resolveActiveTheme({ ...base, policy: "schedule", prefersDark: true, nowMinutes: 12 * 60 }) === "light",
  "schedule noon",
);
assert(
  resolveActiveTheme({ ...base, policy: "schedule", prefersDark: true, nowMinutes: 20 * 60 }) === "midnight",
  "schedule evening",
);

console.log(`appearance.selftest: ok (${APP_THEMES.length} themes)`);
