/** Mirrors Rust `userfiles::is_uri_token` for UI branches (#145). */

function isUriToken(token: string): boolean {
  const t = token.trim();
  return t.startsWith("content://") || t.startsWith("file://");
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

assert(isUriToken("content://com.android/providers/downloads/document/1"), "content");
assert(isUriToken("file:///tmp/x.zip"), "file uri");
assert(!isUriToken("/Users/me/vault.zip"), "path");
assert(!isUriToken("  "), "blank");

console.log("userfilesToken.selftest.ts: ok");
