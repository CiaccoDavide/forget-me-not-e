/**
 * Run: npx --yes vite-node src/clip/bookmarklet.selftest.ts
 *
 * The bookmarklet (#33) must be valid JavaScript and build the clip link the
 * Rust side parses (`parse_clip_link`).
 */
import { BOOKMARKLET, bookmarkletSource } from "./bookmarklet";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

assert(BOOKMARKLET.startsWith("javascript:"), "javascript: URL");
assert(!/\s/.test(BOOKMARKLET), "no raw whitespace (browsers mangle it)");

// Run it against a fake page and capture where it navigates.
const sel = {
  rangeCount: 1,
  isCollapsed: false,
  getRangeAt: () => ({ cloneContents: () => "<b>picked</b>" }),
};
const loc = { href: "https://example.com/a?b=1&c=2" };
const doc = {
  title: "A & B",
  createElement: () => {
    const parts: string[] = [];
    return {
      appendChild: (x: string) => parts.push(x),
      get innerHTML() {
        return parts.join("");
      },
    };
  },
};
new Function("getSelection", "location", "document", bookmarkletSource())(() => sel, loc, doc);
const u = new URL(loc.href);
assert(u.protocol === "forgetmenote:" && u.host === "clip", `scheme/host: ${loc.href}`);
assert(u.searchParams.get("url") === "https://example.com/a?b=1&c=2", "url round-trips");
assert(u.searchParams.get("title") === "A & B", "title round-trips");
assert(u.searchParams.get("selection") === "<b>picked</b>", "selection round-trips");

// No selection: whole page, no selection param.
const loc2 = { href: "https://example.com/" };
new Function("getSelection", "location", "document", bookmarkletSource())(
  () => ({ rangeCount: 0, isCollapsed: true }),
  loc2,
  doc,
);
assert(!new URL(loc2.href).searchParams.has("selection"), "no selection param");

console.log("bookmarklet: ok");
