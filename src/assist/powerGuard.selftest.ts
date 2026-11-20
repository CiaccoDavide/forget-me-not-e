/**
 * Run: npx vite-node src/assist/powerGuard.selftest.ts
 * Assist on phones stops on heat / low battery; heavy recipes wait for a charger (#187).
 */
import { heavyRecipeNeedsConfirm, parsePowerState, powerStopReason } from "./powerGuard";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const ok = { level: 80, charging: false, thermal: 0 };
assert(powerStopReason(ok) === null, "fine");
// PowerManager THERMAL_STATUS_SEVERE = 3 and up stop the reply.
assert(powerStopReason({ ...ok, thermal: 2 }) === null, "moderate keeps going");
assert(powerStopReason({ ...ok, thermal: 3 }) === "thermal", "severe stops");
assert(powerStopReason({ ...ok, thermal: 6 }) === "thermal", "shutdown stops");
// Battery at or under 15 % and not charging.
assert(powerStopReason({ ...ok, level: 15 }) === "battery", "15 % stops");
assert(powerStopReason({ ...ok, level: 16 }) === null, "16 % ok");
assert(powerStopReason({ ...ok, level: 10, charging: true }) === null, "charging ok");
// Heat wins when both apply.
assert(powerStopReason({ level: 5, charging: false, thermal: 4 }) === "thermal", "heat first");
assert(powerStopReason(null) === null, "unknown (desktop) never stops");

// Heavy recipes on battery ask first, only with the setting on.
assert(heavyRecipeNeedsConfirm({ heavy: true, chargingOnly: true, charging: false }), "ask");
assert(!heavyRecipeNeedsConfirm({ heavy: true, chargingOnly: true, charging: true }), "charging");
assert(!heavyRecipeNeedsConfirm({ heavy: true, chargingOnly: false, charging: false }), "setting off");
assert(!heavyRecipeNeedsConfirm({ heavy: false, chargingOnly: true, charging: false }), "light recipe");
assert(!heavyRecipeNeedsConfirm({ heavy: true, chargingOnly: true, charging: null }), "unknown → go");

assert(JSON.stringify(parsePowerState('{"level":42,"charging":true,"thermal":1}')) === '{"level":42,"charging":true,"thermal":1}', "parse");
assert(parsePowerState("nope") === null && parsePowerState('{"level":"x"}') === null, "bad input");

console.log("powerGuard.selftest: ok");
