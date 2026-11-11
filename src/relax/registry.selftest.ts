/**
 * Run: npx --yes vite-node src/relax/registry.selftest.ts
 *
 * Every Relax game has a unique id and its strings exist in en.json (#129).
 */
import { readFileSync } from "node:fs";
import { RELAX_GAMES } from "./registry";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const en = JSON.parse(readFileSync("locales/en.json", "utf8")) as Record<string, unknown>;
function has(key: string): boolean {
  let cur: unknown = en;
  for (const part of key.split(".")) {
    if (!cur || typeof cur !== "object") return false;
    cur = (cur as Record<string, unknown>)[part];
  }
  return typeof cur === "string" && cur.length > 0;
}

const ids = new Set<string>();
for (const game of RELAX_GAMES) {
  assert(/^[a-z][a-z0-9-]*$/.test(game.id), `bad game id ${game.id}`);
  assert(!ids.has(game.id), `duplicate game id ${game.id}`);
  ids.add(game.id);
  for (const key of [game.titleKey, game.blurbKey, game.howToKey]) {
    assert(has(key), `${game.id}: missing en.json key ${key}`);
  }
  assert(typeof game.load === "function", `${game.id}: load must be a lazy import`);
}

console.log(`relax registry selftest ok (${RELAX_GAMES.length} games)`);
