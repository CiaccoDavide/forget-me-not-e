/**
 * Run: npx vite-node src/ui/tokens.selftest.ts
 * Guard for #62: muted text meets WCAG AA (4.5:1) on every solid surface in
 * every theme defined in tokens.css.
 */
import { readFileSync } from "node:fs";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");

function rgb(hex: string): number[] {
  let h = hex.replace("#", "");
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
}
function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const blocks = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)];
let checked = 0;
for (const [, selector, body] of blocks) {
  const muted = body.match(/--muted:\s*(#[0-9a-fA-F]{3,6})/)?.[1];
  if (!muted) continue;
  const surfaces = [...body.matchAll(/--(bg|bg-elevated|panel-solid|surface-[a-z]+):\s*(#[0-9a-fA-F]{3,6})/g)];
  for (const [, name, color] of surfaces) {
    const ratio = contrast(muted, color);
    assert(ratio >= 4.5, `${selector.trim()}: --muted on --${name} is ${ratio.toFixed(2)}:1`);
    checked += 1;
  }
}
assert(checked > 10, `only checked ${checked} pairs`);

for (const n of [1, 2, 3, 4, 5, 6]) {
  assert(
    new RegExp(`--space-${n}:\\s*[\\d.]+rem`).test(css),
    `missing --space-${n} (#128)`,
  );
}

console.log(`tokens.selftest: ok (${checked} muted/surface pairs ≥ 4.5:1)`);
