/**
 * Run: npx vite-node src/app/phoneBack.selftest.ts
 */
import { resolvePhoneBack } from "./phoneBack";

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

console.log("phoneBack.selftest: ok");
