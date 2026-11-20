/**
 * Run: npx vite-node src/editor/pushToTalk.selftest.ts
 * Mobile format bar mic: hold to talk, or tap to toggle (#147).
 */
import { PTT_TAP_MS, initialPtt, pttCancel, pttPress, pttRelease } from "./pushToTalk";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

// Hold: press starts, release after the tap window stops.
let s = initialPtt;
let r = pttPress(s, 1000);
assert(r.action === "start", "press starts");
s = r.state;
r = pttRelease(s, 1000 + PTT_TAP_MS + 500);
assert(r.action === "stop" && r.state.mode === "idle", "long hold stops on release");

// Tap: quick release keeps recording; next press stops.
s = pttPress(initialPtt, 0).state;
r = pttRelease(s, 120);
assert(r.action === "none" && r.state.mode === "toggle", "quick tap → keep recording");
r = pttPress(r.state, 4000);
assert(r.action === "stop" && r.state.mode === "idle", "second tap stops");
r = pttRelease(r.state, 4050);
assert(r.action === "none", "release after the stopping tap does nothing");

// Finger slides off / system cancels the touch while holding → stop.
s = pttPress(initialPtt, 0).state;
r = pttCancel(s);
assert(r.action === "stop" && r.state.mode === "idle", "cancel while holding stops");
// Cancel in toggle mode keeps recording (the user already let go).
s = pttRelease(pttPress(initialPtt, 0).state, 50).state;
assert(pttCancel(s).action === "none", "cancel in toggle mode ignored");

// Busy (transcribing): a press does nothing.
r = pttPress(initialPtt, 0, { busy: true });
assert(r.action === "none" && r.state.mode === "idle", "busy ignores press");

// Recording stopped elsewhere (e.g. error): a press starts fresh.
r = pttPress({ mode: "toggle", pressedAt: 0 }, 10, { recording: false });
assert(r.action === "start" && r.state.mode === "hold", "stale toggle state resets");

console.log("pushToTalk.selftest: ok");
