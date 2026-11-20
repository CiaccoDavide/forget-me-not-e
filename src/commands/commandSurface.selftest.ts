/**
 * Run: npx vite-node src/commands/commandSurface.selftest.ts
 * Command overlay falls back to the command palette without Needle (#148).
 */
import { commandSurface } from "./commandSurface";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

assert(commandSurface({ needle: true }) === "overlay", "desktop keeps the overlay");
assert(commandSurface({ needle: false }) === "palette", "no Needle → palette");
console.log("commandSurface.selftest: ok");
