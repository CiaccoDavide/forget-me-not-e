/**
 * Run: npx vite-node src/app/editorViewMode.selftest.ts
 * Phones show one editor view at a time (#198).
 */
import { effectiveEditorViewMode } from "./editorViewMode";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

// The saved default is Split; a phone opens it in Edit.
assert(effectiveEditorViewMode("split", "phone") === "edit", "phone split → edit");
assert(effectiveEditorViewMode("preview", "phone") === "preview", "phone keeps preview");
assert(effectiveEditorViewMode("edit", "phone") === "edit", "phone keeps edit");
// Desktop and tablet modes are unchanged.
for (const ff of ["desktop", "tablet"] as const) {
  for (const m of ["edit", "split", "preview"] as const) {
    assert(effectiveEditorViewMode(m, ff) === m, `${ff} ${m} unchanged`);
  }
}

console.log("editorViewMode.selftest: ok");
