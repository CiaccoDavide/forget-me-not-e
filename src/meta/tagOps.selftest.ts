/**
 * Run: npx vite-node src/meta/tagOps.selftest.ts
 * Bulk tag / category frontmatter patches (#124).
 */
import { parseFrontmatter } from "./frontmatter";
import { patchNoteTags } from "./tagOps";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const base = `---\ntags:\n  - alpha\ncategory: Work\n---\nBody\n`;

const added = patchNoteTags(base, { kind: "add", tag: "Beta" });
assert(added, "add returns markdown");
assert(parseFrontmatter(added!).meta.tags.includes("Beta"), "add tag");
assert(patchNoteTags(added!, { kind: "add", tag: "beta" }) === null, "add noop on dup key");

const removed = patchNoteTags(base, { kind: "remove", tag: "ALPHA" });
assert(removed, "remove returns markdown");
assert(!parseFrontmatter(removed!).meta.tags.some((t) => t.toLowerCase() === "alpha"), "remove tag");
assert(patchNoteTags(removed!, { kind: "remove", tag: "alpha" }) === null, "remove noop");

const cat = patchNoteTags(base, { kind: "category", category: "Home" });
assert(parseFrontmatter(cat!).meta.category === "Home", "set category");
const cleared = patchNoteTags(cat!, { kind: "category", category: null });
assert(parseFrontmatter(cleared!).meta.category === null, "clear category");

assert(patchNoteTags("# no fm\n", { kind: "add", tag: "x" })?.includes("tags:"), "add creates fm");

console.log("tagOps.selftest: ok");
