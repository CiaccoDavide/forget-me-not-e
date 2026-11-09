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

// --- #45: large vault re-index after one save stays fast and correct.
{
  const N = 5000;
  const big = Array.from({ length: N }, (_, i) => ({
    path: `notes/n${i}.md`,
    name: `n${i}`,
    modifiedMs: 1,
  }));
  const body = (i: number) =>
    `---\ntags: [t${i % 7}]\n---\n# Note ${i}\nSee [[n${(i + 1) % N}]] and [[notes/n${(i + 2) % N}]] and [[missing-${i}]].\n- [ ] task ${i}\n`;
  const all = new Map(big.map((e, i) => [e.path, body(i)]));
  const bigCache: VaultCache = new Map();
  await patchVaultData(big, bigCache, { contentOverrides: all });

  const started = performance.now();
  const after = await patchVaultData(big, bigCache, {
    forcePaths: new Set(["notes/n0.md"]),
    contentOverrides: new Map([["notes/n0.md", body(0) + "edited\n"]]),
  });
  const ms = performance.now() - started;
  assert(ms < 50, `re-index after one save took ${ms.toFixed(1)} ms`);
  console.log(`  re-index after one save (5000 notes): ${ms.toFixed(1)} ms`);
  const n0 = after.index.byPath.get("notes/n0.md");
  assert(n0?.wikiPaths.includes("notes/n1.md") && n0.wikiPaths.includes("notes/n2.md"), "links resolve");
  assert(!n0!.wikiPaths.some((p) => p.includes("missing")), "missing stays unresolved");

  // Adding the missing target resolves the existing link (list changed).
  const grown = [...big, { path: "missing-0.md", name: "missing-0", modifiedMs: 1 }];
  const later = await patchVaultData(grown, bigCache, {
    contentOverrides: new Map([["missing-0.md", "# new"]]),
  });
  assert(
    later.index.byPath.get("notes/n0.md")?.wikiPaths.includes("missing-0.md"),
    "link resolves once its target exists",
  );
}

console.log("vaultIndex.selftest: ok");
