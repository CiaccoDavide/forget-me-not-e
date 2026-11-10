/**
 * Run: npx vite-node src/ui/csp.selftest.ts
 * Guard for #83: CodeMirror injects a <style> tag at runtime (style-mod).
 * Tauri's asset CSP modification otherwise nonces style-src, which voids
 * 'unsafe-inline' and leaves .cm-scroller as block → gutters above content.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const conf = JSON.parse(
  readFileSync(join(root, "src-tauri/tauri.conf.json"), "utf8"),
) as {
  app?: {
    security?: {
      csp?: string;
      dangerousDisableAssetCspModification?: boolean | string[];
    };
  };
};

const security = conf.app?.security;
assert(security, "tauri.conf.json missing app.security");

const csp = security.csp ?? "";
assert(
  /style-src[^;]*'unsafe-inline'/.test(csp),
  "CSP must allow style-src 'unsafe-inline' for CodeMirror runtime styles",
);

const disabled = security.dangerousDisableAssetCspModification;
const styleSrcUnlocked =
  disabled === true ||
  (Array.isArray(disabled) && disabled.includes("style-src"));
assert(
  styleSrcUnlocked,
  "dangerousDisableAssetCspModification must include style-src " +
    "(otherwise Tauri nonces style-src and voids 'unsafe-inline')",
);

console.log("csp.selftest: ok (style-src keeps 'unsafe-inline' without Tauri nonce)");
