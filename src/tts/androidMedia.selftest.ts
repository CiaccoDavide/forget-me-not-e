/**
 * Run: npx vite-node src/tts/androidMedia.selftest.ts
 * Read aloud ↔ Android media session (#185): player changes → bridge calls.
 */
import { mediaCalls, mediaCommand } from "./androidMedia";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const idle = { playing: false, paused: false };
const playing = { playing: true, paused: false };
// The player keeps `playing` true while paused (player.ts).
const paused = { playing: true, paused: true };
const kinds = (a: typeof idle, b: typeof idle) =>
  mediaCalls(a, b).map((c) => (c.kind === "state" ? `state:${c.playing}` : c.kind)).join();

assert(kinds(idle, playing) === "start", "play starts the session");
assert(kinds(playing, paused) === "state:false", "pause updates the notification");
assert(kinds(paused, playing) === "state:true", "resume updates it");
assert(kinds(playing, idle) === "stop", "stop ends the session");
assert(kinds(paused, idle) === "stop", "stop while paused");
assert(kinds(idle, paused) === "start,state:false", "starting paused");
assert(kinds(playing, playing) === "", "no change, no call");
assert(kinds(idle, idle) === "", "idle stays quiet");

// Commands from the notification / focus loss / noisy broadcast.
assert(mediaCommand("pause") === "pause" && mediaCommand("resume") === "resume", "known");
assert(mediaCommand("stop") === "stop", "stop");
assert(mediaCommand("rm -rf") === null && mediaCommand(undefined) === null, "unknown ignored");

console.log("androidMedia.selftest: ok");
