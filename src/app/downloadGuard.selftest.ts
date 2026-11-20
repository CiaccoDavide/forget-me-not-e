/**
 * Run: npx vite-node src/app/downloadGuard.selftest.ts
 * Model downloads on phones: ask on mobile data; RAM-aware picker (#186).
 */
import {
  downloadSizeLabel,
  needsMeteredConfirm,
  whisperSizesFor,
} from "./downloadGuard";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

// Only phones on a metered network with Wi-Fi only on are asked.
assert(needsMeteredConfirm({ mobile: true, wifiOnly: true, metered: true }), "ask");
assert(!needsMeteredConfirm({ mobile: true, wifiOnly: true, metered: false }), "Wi-Fi: go");
assert(!needsMeteredConfirm({ mobile: true, wifiOnly: false, metered: true }), "setting off: go");
assert(!needsMeteredConfirm({ mobile: false, wifiOnly: true, metered: true }), "desktop unchanged");
// Unknown network (bridge missing) on a phone: be safe, ask.
assert(needsMeteredConfirm({ mobile: true, wifiOnly: true, metered: null }), "unknown → ask");

// Whisper sizes: small (835 MB peak, ADR-0013) needs a 4 GB phone.
const all = ["tiny", "base", "small"] as const;
assert(whisperSizesFor(all, { mobile: true, ramGb: 3 }).join() === "tiny,base", "3 GB");
assert(whisperSizesFor(all, { mobile: true, ramGb: 4 }).join() === "tiny,base,small", "4 GB");
assert(whisperSizesFor(all, { mobile: true, ramGb: null }).join() === "tiny,base", "unknown RAM");
assert(whisperSizesFor(all, { mobile: false, ramGb: 2 }).join() === "tiny,base,small", "desktop");

assert(downloadSizeLabel(64_000_000) === " (64 MB)", downloadSizeLabel(64_000_000));
assert(downloadSizeLabel(1_300_000_000) === " (1.3 GB)", downloadSizeLabel(1_300_000_000));
assert(downloadSizeLabel(undefined) === "" && downloadSizeLabel(0) === "", "no size");

console.log("downloadGuard.selftest: ok");
