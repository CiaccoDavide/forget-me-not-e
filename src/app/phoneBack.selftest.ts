/**
 * Run: npx vite-node src/app/phoneBack.selftest.ts
 */
import { pushBackDismiss, resolvePhoneBack, runBackDismiss } from "./phoneBack";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

assert(
  resolvePhoneBack({
    overlayOpen: true,
    phoneNoteOpen: true,
    mainModeIsNote: false,
  }) === "close-overlay",
  "overlay wins",
);

assert(
  resolvePhoneBack({
    overlayOpen: false,
    phoneNoteOpen: true,
    mainModeIsNote: false,
  }) === "mode-to-notes",
  "mode before note",
);

assert(
  resolvePhoneBack({
    overlayOpen: false,
    phoneNoteOpen: true,
    mainModeIsNote: true,
  }) === "note-to-list",
  "note to list",
);

assert(
  resolvePhoneBack({
    overlayOpen: false,
    phoneNoteOpen: false,
    mainModeIsNote: true,
  }) === "exit",
  "root exits",
);

// Sheets (#194): Back closes the topmost one before any screen-level step.
{
  const log: string[] = [];
  const releaseA = pushBackDismiss(() => log.push("a"));
  const releaseB = pushBackDismiss(() => log.push("b"));
  assert(runBackDismiss() === true && log.join() === "b", "topmost first");
  releaseB(); // closing after Back is harmless
  releaseA(); // closed by tap-out: no longer on the stack
  assert(runBackDismiss() === false, "empty stack → screen-level back");
  assert(log.join() === "b", "released dismissers don't run");

  // The same callback pushed twice (StrictMode) is two independent entries.
  const fn = () => log.push("c");
  const r1 = pushBackDismiss(fn);
  pushBackDismiss(fn);
  r1();
  assert(runBackDismiss() === true && log.join() === "b,c", "second entry kept");
  assert(runBackDismiss() === false, "stack drained");
}

console.log("phoneBack.selftest: ok");
