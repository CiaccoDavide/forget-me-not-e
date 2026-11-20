#!/usr/bin/env node
/**
 * Phone layout audit (#206), driven over Chrome DevTools Protocol.
 *
 * Expects the debug app freshly installed (data cleared) and its WebView
 * DevTools socket forwarded to --port; `scripts/android-ui-audit.sh` does
 * that. Visits the welcome screen, Notes, a note, every mode and every
 * Settings tab in dark, light and RTL, and for each step records:
 *
 *   FAIL  page-level horizontal scroll
 *   FAIL  elements reaching past the viewport edge
 *   FAIL  horizontal scrollers that aren't on the allowlist below
 *   FAIL  a pane title truncated to a stub under 48 px (warn when merely truncated)
 *   FAIL  header / bottom-nav buttons smaller than 44 px (40 px wide in
 *         segmented controls) — shared phone rules, #207
 *   warn  clipped `overflow: hidden` boxes (content cut without ellipsis)
 *
 * Writes report.md, report.json and one PNG per step to --out.
 * Exit code: 0 pass, 1 layout failures, 2 the run itself broke.
 *
 *   node scripts/android-ui-audit.mjs --port 9222 --out /tmp/audit
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith("--")) acc.push([a.slice(2), all[i + 1]?.startsWith("--") ? true : all[i + 1] ?? true]);
    return acc;
  }, []),
);
const PORT = Number(args.port ?? 9222);
const OUT = String(args.out ?? "android-ui-audit");

/** Horizontal scrollers that are meant to scroll sideways. */
const ALLOWED_SCROLLERS = [
  ".mobile-format-bar-scroll", // phone format bar (#140)
  ".board-body", // task board: one column per screen (#200)
  ".cm-scroller", // CodeMirror (long lines without wrapping)
  ".editor-preview pre", // code blocks in the preview
  ".editor-preview table", // wide tables in the preview
  ".theme-preset-grid",
];

const VARIANTS = [
  { id: "dark", theme: "dark", mode: "dark", dir: "ltr" },
  { id: "light", theme: "light", mode: "light", dir: "ltr" },
  { id: "rtl", theme: "dark", mode: "dark", dir: "rtl" },
];

// ---------------------------------------------------------------- CDP

async function connect() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
  const page = list.find((p) => p.type === "page") ?? list[0];
  if (!page) throw new Error(`no page on DevTools port ${PORT}`);
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
  let id = 0;
  const pending = new Map();
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    if (msg.error) p.reject(new Error(msg.error.message));
    else p.resolve(msg.result);
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const my = ++id;
      pending.set(my, { resolve, reject });
      ws.send(JSON.stringify({ id: my, method, params }));
    });
  const evaluate = async (fn, ...fnArgs) => {
    const expression = `(${fn})(...${JSON.stringify(fnArgs)})`;
    const r = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (r.exceptionDetails) {
      throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    }
    return r.result.value;
  };
  return { send, evaluate, close: () => ws.close() };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------- in-page code

/** Runs in the page: layout problems at the current step. */
function auditPage(allowed) {
  const vw = document.documentElement.clientWidth;
  const allowSel = allowed.join(",");
  const label = (el) =>
    el.tagName.toLowerCase() +
    (el.id ? `#${el.id}` : "") +
    [...el.classList].slice(0, 3).map((c) => `.${c}`).join("");
  const text = (el) => (el.innerText || el.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 50);
  const visible = (el, cs, r) =>
    cs.display !== "none" && cs.visibility !== "hidden" && r.width >= 2 && r.height >= 2;

  const fails = [];
  const warns = [];
  const pageOver = document.documentElement.scrollWidth - vw;
  if (pageOver > 1) fails.push({ kind: "page-scroll", el: "html", over: pageOver });

  const beyond = new Set();
  for (const el of document.querySelectorAll("body *")) {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (!visible(el, cs, r)) continue;
    if (el.closest("[aria-hidden='true'], .visually-hidden")) continue;
    const inAllowed = el.parentElement?.closest(allowSel);

    if (!inAllowed && cs.position !== "fixed" && (r.right > vw + 1 || r.left < -1)) {
      beyond.add(el);
      // Report the outermost element only.
      if (!(el.parentElement && beyond.has(el.parentElement))) {
        fails.push({
          kind: "beyond-viewport",
          el: label(el),
          over: Math.round(Math.max(r.right - vw, -r.left)),
          text: text(el),
        });
      }
    }

    const over = el.scrollWidth - el.clientWidth;
    if (over <= 2 || r.width < 40) continue;
    if (/(auto|scroll)/.test(cs.overflowX)) {
      if (!el.matches(allowSel) && !inAllowed) {
        fails.push({ kind: "h-scroller", el: label(el), over, text: text(el) });
      }
    } else if (/(hidden|clip)/.test(cs.overflowX) && cs.textOverflow !== "ellipsis") {
      if (!inAllowed) warns.push({ kind: "clipped", el: label(el), over, text: text(el) });
    }
  }
  // Pane titles must stay readable (#207).
  for (const title of document.querySelectorAll(".editor-pane > .editor-toolbar .editor-title")) {
    const r = title.getBoundingClientRect();
    if (!r.height || title.closest("[hidden]") || getComputedStyle(title).display === "none") continue;
    if (!title.offsetParent) continue;
    const cut = title.scrollWidth - title.clientWidth;
    if (cut <= 1) continue; // fits, however short
    const entry = { el: label(title), over: cut, text: text(title) };
    // Squeezed to a stub (Calendar's title once showed as "C…").
    if (r.width < 48) fails.push({ kind: "title-collapsed", ...entry });
    else warns.push({ kind: "title-truncated", ...entry });
  }
  // Touch targets in pane headers and the bottom nav (#207). Breadcrumb
  // links are part of the title text and exempt.
  for (const b of document.querySelectorAll(
    ".editor-pane > .editor-toolbar button, .mobile-bottom-nav button",
  )) {
    if (!b.offsetParent || b.closest(".editor-breadcrumb, .menu-popover")) continue;
    const r = b.getBoundingClientRect();
    const minW = b.closest(".segmented") ? 40 : 44;
    if (r.height < 43.5 || r.width < minW - 0.5) {
      fails.push({ kind: "small-target", el: label(b), over: Math.round(Math.max(44 - r.height, minW - r.width)), text: text(b) });
    }
  }
  return { vw, fails: fails.slice(0, 20), warns: warns.slice(0, 20) };
}

function applyVariant(v) {
  const root = document.documentElement;
  root.dataset.theme = v.theme;
  root.dataset.themeMode = v.mode;
  root.dir = v.dir;
  return true;
}

// --------------------------------------------------------------- the run

async function main() {
  await mkdir(OUT, { recursive: true });
  const cdp = await connect();
  await cdp.send("Page.enable").catch(() => {});
  const results = [];

  const shot = async (variant, step) => {
    try {
      const { data } = await cdp.send("Page.captureScreenshot", { format: "png" });
      const dir = join(OUT, variant);
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, `${step}.png`), Buffer.from(data, "base64"));
    } catch {
      /* screenshots are best-effort */
    }
  };
  const audit = async (variant, step) => {
    await sleep(250);
    const r = await cdp.evaluate(auditPage, ALLOWED_SCROLLERS);
    results.push({ variant: variant.id, step, ...r });
    await shot(variant.id, step);
    const mark = r.fails.length ? "FAIL" : r.warns.length ? "warn" : "ok  ";
    console.log(`${mark} ${variant.id.padEnd(5)} ${step}${r.fails.length ? `  (${r.fails.length})` : ""}`);
  };
  const click = (sel, wait = 900) =>
    cdp
      .evaluate((s) => {
        const el = document.querySelector(s);
        if (!el) return false;
        el.click();
        return true;
      }, sel)
      .then(async (ok) => {
        await sleep(wait);
        return ok;
      });
  const setVariant = (v) => cdp.evaluate(applyVariant, v);

  // 1. Welcome screen, in every variant.
  const atGate = await cdp.evaluate(() => !!document.querySelector(".vault-gate"));
  if (!atGate) throw new Error("expected the welcome screen: clear the app's data first");
  for (const v of VARIANTS) {
    await setVariant(v);
    await audit(v, "00-welcome");
  }

  // 2. Scratch vault with example notes.
  await setVariant(VARIANTS[0]);
  const created = await cdp.evaluate(async () => {
    const input = document.querySelector(".vault-gate input[type=text]");
    if (!input) return false;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    set.call(input, "UI audit");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise((r) => setTimeout(r, 300));
    document.querySelector(".vault-gate-actions .btn-primary")?.click();
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 250));
      if (document.querySelector(".mobile-bottom-nav")) return true;
    }
    return false;
  });
  if (!created) throw new Error("could not create the scratch vault (is this a phone-sized screen?)");
  await sleep(1500);

  // Modes reachable from the bottom nav and the More sheet.
  const modes = await cdp.evaluate(async () => {
    const pinned = [...document.querySelectorAll(".mobile-bottom-nav [data-mode]")]
      .map((b) => b.dataset.mode)
      .filter((m) => m !== "new" && m !== "more");
    document.querySelector('.mobile-bottom-nav [data-mode="more"]')?.click();
    await new Promise((r) => setTimeout(r, 500));
    const more = [...document.querySelectorAll(".mobile-bottom-nav-sheet [data-mode]")].map(
      (b) => b.dataset.mode,
    );
    document.querySelector(".mobile-bottom-nav-backdrop")?.click();
    await new Promise((r) => setTimeout(r, 400));
    return { pinned, more };
  });

  const openMode = async (mode) => {
    if (modes.pinned.includes(mode)) return click(`.mobile-bottom-nav [data-mode="${mode}"]`, 1200);
    await click('.mobile-bottom-nav [data-mode="more"]', 500);
    return click(`.mobile-bottom-nav-sheet [data-mode="${mode}"]`, 1200);
  };

  // 3. Every mode, a note and every Settings tab, per variant.
  for (const v of VARIANTS) {
    await setVariant(v);
    let n = 1;
    const step = (name) => `${String(n++).padStart(2, "0")}-${name}`;
    for (const mode of [...modes.pinned, ...modes.more]) {
      if (!(await openMode(mode))) continue;
      await setVariant(v); // panels can re-apply appearance on mount
      await audit(v, step(mode));
      if (mode === "note") {
        // Open the first note from the list.
        if (await click(".sidebar .tree-row.note", 1500)) {
          await audit(v, step("note-editor"));
          await click(".mobile-back-btn", 800);
        }
      }
      if (mode === "settings") {
        const tabs = await cdp.evaluate(() => document.querySelectorAll("[role=tab]").length);
        for (let i = 0; i < tabs; i++) {
          await cdp.evaluate((idx) => document.querySelectorAll("[role=tab]")[idx]?.click(), i);
          await sleep(500);
          const name = await cdp.evaluate(
            (idx) => (document.querySelectorAll("[role=tab]")[idx]?.textContent || `tab${idx}`).trim(),
            i,
          );
          await audit(v, step(`settings-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`));
        }
      }
    }
  }
  cdp.close();

  // 4. Report.
  const failed = results.filter((r) => r.fails.length);
  const warned = results.filter((r) => r.warns.length);
  const lines = [
    `# Phone layout audit`,
    "",
    `${results.length} steps · ${failed.length} failing · ${warned.length} with warnings · viewport ${results[0]?.vw ?? "?"} px`,
    "",
  ];
  for (const r of results) {
    if (!r.fails.length && !r.warns.length) continue;
    lines.push(`## ${r.variant} / ${r.step}`, "");
    for (const f of r.fails) lines.push(`- **FAIL** ${f.kind} \`${f.el}\` +${f.over}px ${f.text ? `“${f.text}”` : ""}`);
    for (const w of r.warns) lines.push(`- warn ${w.kind} \`${w.el}\` +${w.over}px ${w.text ? `“${w.text}”` : ""}`);
    lines.push("");
  }
  await writeFile(join(OUT, "report.md"), lines.join("\n"));
  await writeFile(join(OUT, "report.json"), JSON.stringify(results, null, 2));
  console.log(`\n${failed.length ? "FAIL" : "PASS"}: ${failed.length} of ${results.length} steps failing. Report: ${join(OUT, "report.md")}`);
  process.exitCode = failed.length ? 1 : 0;
}

main().catch((err) => {
  console.error(`audit broke: ${err.message}`);
  process.exitCode = 2;
});
