/**
 * Run: npx vite-node src/app/androidBridge.selftest.ts
 * Android safe-area insets → CSS vars (#189).
 */
import { applyAndroidInsets, insetsToCss, parseInsets } from "./androidBridge";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const css = insetsToCss({ top: 41.14, right: 0, bottom: 32, left: 0 });
assert(css["--safe-top"] === "41px" && css["--safe-bottom"] === "32px", JSON.stringify(css));
assert(css["--safe-left"] === "0px" && css["--safe-right"] === "0px", "zeros kept");

// Garbage from the bridge never produces broken CSS.
const bad = insetsToCss({ top: Number.NaN, right: -5, bottom: Infinity, left: 3.6 });
assert(bad["--safe-top"] === "0px" && bad["--safe-right"] === "0px", JSON.stringify(bad));
assert(bad["--safe-bottom"] === "0px" && bad["--safe-left"] === "4px", JSON.stringify(bad));

assert(parseInsets('{"top":24,"right":0,"bottom":48,"left":0}')?.bottom === 48, "parse");
assert(parseInsets("not json") === null && parseInsets("") === null, "bad JSON → null");
assert(parseInsets('{"top":"x"}') === null, "non-numeric → null");

// Applies to a style target.
const set: Record<string, string> = {};
applyAndroidInsets({ top: 10, right: 0, bottom: 20, left: 0 }, { setProperty: (k: string, v: string) => (set[k] = v) });
assert(set["--safe-top"] === "10px" && set["--safe-bottom"] === "20px", JSON.stringify(set));

console.log("androidBridge.selftest: ok");
