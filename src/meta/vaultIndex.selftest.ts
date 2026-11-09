/**
 * Run: npx --yes vite-node src/meta/vaultIndex.selftest.ts
 *
 * Unreadable notes are reported and retried, not silently indexed as empty (#54).
 * Outside Tauri, `readNote` throws, which stands in for a read failure.
 */
import { patchVaultData, type VaultCache } from "./vaultIndex";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const list = [
  { path: "ok.md", name: "ok", modifiedMs: 1 },
  { path: "broken.md", name: "broken", modifiedMs: 1 },
];
const cache: VaultCache = new Map();
const data = await patchVaultData(list, cache, {
  contentOverrides: new Map([["ok.md", "- [ ] task #tag"]]),
});
assert(data.readErrors.length === 1 && data.readErrors[0] === "broken.md", `readErrors=${data.readErrors}`);
assert(!cache.has("broken.md"), "failure is not cached, so it is retried");
assert(cache.has("ok.md"), "readable note is cached");
assert(data.tasks.length === 1, "readable note still indexed");

console.log("vaultIndex.selftest: ok");
