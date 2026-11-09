/**
 * Run: npx vite-node src/audio/overlayDismiss.selftest.ts
 * Audio capture overlay dismissal (#59): never throw away a recording.
 */
import { overlayDismissAction } from "./overlayDismiss";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

assert(overlayDismissAction("recording", "backdrop") === "ignore", "stray click while recording");
assert(overlayDismissAction("recording", "escape") === "stop", "Escape stops and saves");
for (const phase of ["saving", "transcribing"] as const) {
  assert(overlayDismissAction(phase, "backdrop") === "ignore", `${phase} backdrop`);
  assert(overlayDismissAction(phase, "escape") === "ignore", `${phase} escape`);
}
for (const phase of ["idle", "ready", "error"] as const) {
  assert(overlayDismissAction(phase, "backdrop") === "close", `${phase} backdrop closes`);
  assert(overlayDismissAction(phase, "escape") === "close", `${phase} escape closes`);
}
console.log("overlayDismiss.selftest: ok");
