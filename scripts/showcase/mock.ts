/**
 * Fake Tauri backend for the README showcase GIF (see scripts/showcase/README.md).
 * Serves an in-memory demo vault so the real UI can run in a plain browser
 * without touching any real vault. Unknown commands resolve to null and are
 * logged as `[showcase] unmocked <cmd>`.
 */
import pkg from "../../package.json";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";

const DAY = 86_400_000;
const now = new Date();
const ymd = (offset = 0) => {
  const d = new Date(now.getTime() + offset * DAY);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const notes: Record<string, string> = {
  "Welcome.md": `# Welcome to Forget me not(e)

Your notes are **plain markdown files** on disk. No lock-in, no account.

- Link notes with [[Trip to Lisbon]] and [[Reading list]]
- Tag them: #travel #books
- Tasks and dates live right in the text

## Today

- [ ] Book the Lisbon flights @due(${ymd(0)} 17:00)
- [ ] Reply to Marta about the workshop @due(${ymd(1)} 10:00)
- [x] Back up the vault
`,
  "Trip to Lisbon.md": `# Trip to Lisbon

#travel

Five days of pastel de nata, trams and tiled walls.

## Plan

- [ ] Book flights @due(${ymd(0)} 17:00)
- [ ] Reserve the hostel in Alfama @due(${ymd(3)})
- [ ] Sunset at Miradouro da Senhora do Monte

@event(${ymd(9)} 08:30-11:00 Flight to Lisbon)
@event(${ymd(12)} 19:30 Dinner at Time Out Market)

See also [[Reading list]] for the train books.
`,
  "Reading list.md": `# Reading list

#books

- *The Overstory* — Richard Powers
- *A Pattern Language* — Christopher Alexander
- *Piranesi* — Susanna Clarke

> "Memory is the diary we all carry about with us."
`,
  "Project Atlas/Kickoff.md": `# Atlas kickoff

#work

@event(${ymd(0)} 09:00-11:00 Deep work: Atlas brief)
@event(${ymd(0)} 12:00-13:30 Lunch with Marta)
@event(${ymd(0)} 14:00-15:30 Atlas kickoff call)

- [ ] Draft the one-page brief @due(${ymd(1)} 12:00)
- [ ] Send agenda to the team @due(${ymd(0)} 12:30)
`,
  "Project Atlas/Workshop.md": `# Workshop with Marta

#work

@event(${ymd(2)} 10:00-12:30 Workshop with Marta)
@event(${ymd(5)} 16:00 Retro every:week)
`,
  [`Daily/${ymd(0)}.md`]: `# ${ymd(0)}

## Focus

- [ ] Write the README showcase
- [ ] 25 minutes of deep work
`,
};

let theme = "dusk";
const config: Record<string, unknown> = {
  clientId: null,
  runInBackground: false,
  launchAgentReminders: false,
  notificationPollMinutes: 5,
  quietHoursStart: null,
  quietHoursEnd: null,
  recentVaults: ["/Demo/vault"],
  theme,
  uiLocale: "en",
  themePolicy: "fixed",
  uiFont: "geist",
  editorFont: "geist-mono",
  assistLlamaEnabled: false,
  briefShowOnOpen: false,
  navLabels: true,
  pinnedModes: null,
  lastSeenVersion: pkg.version,
  focusWorkMinutes: 25,
  focusBreakMinutes: 5,
  focusCountdownMinutes: 10,
};

const t = (h: number, m = 0, off = 0) => Math.floor((now.getTime() + off * DAY) / 1000) - h * 3600 - m * 60;
const feeds = [
  { url: "https://example.org/science.xml", title: "Quanta Magazine", topic: "Science" },
  { url: "https://example.org/tech.xml", title: "Ars Technica", topic: "Tech" },
  { url: "https://example.org/design.xml", title: "A List Apart", topic: "Design" },
];
const items = [
  ["Quanta Magazine", feeds[0], "A new proof tightens the net around prime gaps", "Mathematicians closed a decade-old gap using a surprisingly simple sieve.", 1],
  ["Ars Technica", feeds[1], "Local-first software is having a moment", "Sync engines, CRDTs and plain files: why developers are bringing data back home.", 2],
  ["A List Apart", feeds[2], "Designing calm interfaces for busy people", "Less chrome, clearer hierarchy, and the quiet power of good defaults.", 3],
  ["Quanta Magazine", feeds[0], "How ant colonies solve traffic jams", "Collective behaviour that engineers are starting to borrow.", 5],
  ["Ars Technica", feeds[1], "On-device speech recognition gets surprisingly good", "Small Whisper models now run in real time on a laptop CPU.", 7],
  ["Ars Technica", feeds[1], "Why plain text outlives every app", "Decades-old markdown files still open everywhere.", 9],
].map(([, f, title, summary, h], i) => ({
  id: `n${i}`,
  feedUrl: (f as { url: string }).url,
  feedTitle: (f as { title: string }).title,
  title,
  link: "https://example.org/a" + i,
  summary,
  published: t(h as number),
  read: false,
  imageUrl: null,
  imagePath: null,
}));
const newsConfig = { enabled: true, refreshMinutes: 60, feeds, briefHeadlines: true, briefCount: 5, maxThumbMb: 8 };

const mtime = now.getTime() - 3_600_000;
const entry = (p: string) => ({ path: p, name: p.split("/").pop()!.replace(/\.md$/, ""), modifiedMs: mtime });
const missing: Record<string, number> = {};

mockWindows("main");
mockIPC(
  (cmd, args) => {
    const a = (args ?? {}) as Record<string, any>;
    switch (cmd) {
      case "get_last_vault":
      case "open_vault":
        return "/Demo/vault";
      case "plugin:app|version":
        return pkg.version;
      case "github_get_status":
        return { loggedIn: false, clientIdSet: false, dirty: false, isRepo: false };
      case "read_settings":
        return { editorViewMode: "split", noteSort: "modified" };
      case "read_assist_recipes":
        return { version: 1, recipes: [] };
      case "clip_take_pending":
      case "recovered_files":
        return [];
      case "get_platform":
        return "macos";
      case "get_capabilities":
        return {};
      case "get_recent_vaults":
        return ["/Demo/vault"];
      case "get_app_config":
        return config;
      case "list_notes":
      case "list_notes_at":
        return Object.keys(notes).map(entry);
      case "list_folders":
        return ["Daily", "Project Atlas"];
      case "read_note":
      case "read_note_at":
        return notes[a.path] ?? "";
      case "read_notes":
        return (a.paths as string[]).map((p) => notes[p] ?? null);
      case "write_note":
        notes[a.path] = a.content;
        return null;
      case "create_note":
        notes[a.path] = a.body ?? `# ${entry(a.path).name}\n\n`;
        return entry(a.path);
      case "news_get":
      case "news_refresh":
      case "news_set_config":
        return { config: newsConfig, items, errors: {} };
      case "news_starter_pack":
        return feeds;
      case "semantic_index_similar_notes":
      case "list_alarms":
      case "list_media":
      case "list_media_with_remote":
      case "list_trash":
      case "list_focus_sessions":
      case "list_files_under":
        return [];
      case "set_theme":
        theme = a.theme;
        return null;
      default:
        if (!missing[cmd]) {
          missing[cmd] = 1;
          console.warn("[showcase] unmocked", cmd, JSON.stringify(args));
        }
        return null;
    }
  },
  { shouldMockEvents: true },
);
