#!/usr/bin/env node
/**
 * Records the README showcase GIF.
 *
 * Runs the real UI in headless Chrome against `scripts/showcase/mock.ts`
 * (fake Tauri backend + in-memory demo vault), drives a scripted tour with a
 * visible cursor, grabs frames over CDP and encodes them with ffmpeg.
 *
 *   node scripts/showcase/record.mjs [--out docs/images/showcase.gif] [--width 880] [--fps 8] [--speed 3]
 *
 * Needs: Google Chrome, ffmpeg, and `npm install` done. Starts the Vite dev
 * server itself when nothing listens on :1420.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connect } from "./cdp.mjs";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith("--")) acc.push([a.slice(2), all[i + 1]]);
    return acc;
  }, []),
);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = resolve(ROOT, args.out ?? "docs/images/showcase.gif");
const WIDTH = Number(args.width ?? 880);
const FPS = Number(args.fps ?? 8);
const SPEED = Number(args.speed ?? 3); // playback speed-up; drops frames to match
const APP = "http://localhost:1420/scripts/showcase/index.html";
const PORT = 9333;
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const VIEW = { width: 1280, height: 800 };
const TOP_CROP = 28; // empty macOS title-bar strip

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const children = [];
const work = mkdtempSync(join(tmpdir(), "fmn-showcase-"));
const cleanup = () => { children.forEach((c) => c.kill()); rmSync(work, { recursive: true, force: true }); };
process.on("exit", cleanup);

async function up(url) { try { return (await fetch(url)).ok; } catch { return false; } }

if (!(await up("http://localhost:1420/"))) {
  children.push(spawn("npx", ["vite", "--port", "1420", "--strictPort"], { cwd: ROOT, stdio: "ignore" }));
  for (let i = 0; i < 60 && !(await up("http://localhost:1420/")); i++) await sleep(500);
}
children.push(spawn(CHROME, [
  "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${join(work, "profile")}`,
  `--window-size=${VIEW.width},${VIEW.height}`, "--hide-scrollbars", "--force-color-profile=srgb", "about:blank",
], { stdio: "ignore" }));
for (let i = 0; i < 60 && !(await up(`http://127.0.0.1:${PORT}/json/version`)); i++) await sleep(250);

const page = await connect(PORT, "about:blank");
await page.send("Runtime.enable");
await page.send("Page.enable");
await page.send("Emulation.setDeviceMetricsOverride", { ...VIEW, deviceScaleFactor: 1, mobile: false });
await page.send("Page.navigate", { url: APP });
await sleep(3000);

// ------------------------------------------------------------ helpers
const ev = (js) => page.evaluate(js);
const rectOf = (selectorJs) => ev(`(()=>{const e=(${selectorJs});if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height}})()`);
const byText = (tag, text) => `[...document.querySelectorAll(${JSON.stringify(tag)})].find(e=>(e.getAttribute("aria-label")||e.textContent).trim().startsWith(${JSON.stringify(text)}))`;

await ev(`(()=>{
  const c=document.createElement("div");c.id="demo-cursor";
  c.style.cssText="position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transition:transform .55s cubic-bezier(.4,0,.2,1);transform:translate(640px,420px);filter:drop-shadow(0 2px 3px rgba(0,0,0,.6))";
  c.innerHTML='<svg width="22" height="22" viewBox="0 0 22 22"><path d="M3 2l14 8-6 1.8L8.6 18z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  const r=document.createElement("div");r.id="demo-ripple";
  r.style.cssText="position:fixed;z-index:2147483646;pointer-events:none;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;border:2px solid #b9a4ff;opacity:0;";
  document.body.append(r,c);
})()`);

async function moveTo(x, y) {
  await ev(`document.getElementById("demo-cursor").style.transform="translate(${x}px,${y}px)"`);
  await sleep(650);
}
async function click(selectorJs, { hold = 900 } = {}) {
  const r = await rectOf(selectorJs);
  if (!r) throw new Error(`not found: ${selectorJs}`);
  await moveTo(r.x, r.y);
  await ev(`(()=>{const r=document.getElementById("demo-ripple");r.style.left="${r.x}px";r.style.top="${r.y}px";r.animate([{opacity:.9,transform:"scale(.4)"},{opacity:0,transform:"scale(1.6)"}],{duration:450});})()`);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: r.x, y: r.y });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: r.x, y: r.y, button: "left", clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: r.x, y: r.y, button: "left", clickCount: 1 });
  await sleep(hold);
}
async function type(text, delay = 55) {
  for (const ch of text) {
    if (ch === "\n") {
      await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
      await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
    } else await page.send("Input.insertText", { text: ch });
    await sleep(delay);
  }
}

// ------------------------------------------------------------ warm-up (not recorded)
await ev(`document.querySelector("[class*=recent] button")?.click()`);
await sleep(2500);
await ev(`document.querySelector(".cm-content").focus()`);
await page.send("Input.insertText", { text: " " }); // first save builds the vault index
await sleep(2500);
await ev(`(()=>{const v=document.querySelector(".cm-content");v.focus();})()`);
await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 });
await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 });
await sleep(1200);

// ------------------------------------------------------------ frame capture
const frames = [];
let recording = true;
const framesDir = join(work, "frames");
mkdirSync(framesDir);
const grabber = (async () => {
  let n = 0;
  while (recording) {
    const t = Date.now();
    const s = await page.send("Page.captureScreenshot", { format: "jpeg", quality: 82 });
    const file = join(framesDir, `f${String(n++).padStart(5, "0")}.jpg`);
    writeFileSync(file, Buffer.from(s.data, "base64"));
    frames.push({ file, t });
  }
})();

// ------------------------------------------------------------ the tour
const nav = (label) => click(byText("button", label), { hold: 1100 });

await sleep(1200);
// 1. Notes: live markdown + @due chips
await click(`document.querySelector(".cm-content")`, { hold: 300 });
await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "End", code: "End", windowsVirtualKeyCode: 35, modifiers: 4 });
await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "End", code: "End", windowsVirtualKeyCode: 35, modifiers: 4 });
const tomorrow = await ev(`(()=>{const d=new Date(Date.now()+86400000);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")})()`);
await type(`\n- [ ] Pack the camera @due(${tomorrow} 09:00)`, 45);
await sleep(2600); // save debounce + preview render

// 2. Calendar: month overview, then a time-blocked day
await nav("Calendar");
await sleep(1500);
await click(`document.querySelectorAll(".calendar-view-toggle button")[2]`, { hold: 600 });
await ev(`document.querySelectorAll(".calendar-time-grid-hour")[1]?.scrollIntoView({block:"start",behavior:"smooth"})`);
await sleep(2600);

// 3. Focus: start the pomodoro
await nav("Focus");
await click(byText("button", "Start"), { hold: 4500 });

// 4. News
await nav("News");
await sleep(900);
await click(byText("button", "Mark read"), { hold: 1400 });

// 5. Back to Notes: pick a note from the menu, follow the vault
await nav("Notes");
await click(byText("button", "Trip to Lisbon"), { hold: 2400 });
await sleep(600);

recording = false;
await grabber;
page.close();

// ------------------------------------------------------------ encode
const list = join(work, "frames.txt");
const lines = [];
frames.forEach((f, i) => {
  const dur = ((frames[i + 1]?.t ?? f.t + 150) - f.t) / 1000;
  lines.push(`file '${f.file}'`, `duration ${dur.toFixed(3)}`);
});
lines.push(`file '${frames.at(-1).file}'`);
writeFileSync(list, lines.join("\n"));
mkdirSync(dirname(OUT), { recursive: true });
const vf = `crop=${VIEW.width}:${VIEW.height - TOP_CROP}:0:${TOP_CROP},setpts=PTS/${SPEED},fps=${FPS},scale=${WIDTH}:-1:flags=lanczos`;
await new Promise((res, rej) => {
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list,
    "-vf", `${vf},split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`,
    "-loop", "0", OUT], { stdio: "inherit" });
  ff.on("exit", (c) => (c === 0 ? res() : rej(new Error(`ffmpeg exited ${c}`))));
});
console.log(`wrote ${OUT} (${frames.length} frames)`);
process.exit(0);
