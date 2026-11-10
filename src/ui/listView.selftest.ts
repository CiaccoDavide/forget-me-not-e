/**
 * Run: npx vite-node src/ui/listView.selftest.ts
 * Loading states (#69): never show "empty" before the first load finished.
 */
import { listView } from "./listView";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
assert(listView(false, 0) === "loading", "not loaded yet → loading, not empty");
assert(listView(false, 3) === "list", "already have items (refresh) → keep list");
assert(listView(true, 0) === "empty", "loaded and empty");
assert(listView(true, 2) === "list", "loaded with items");
console.log("listView.selftest: ok");
