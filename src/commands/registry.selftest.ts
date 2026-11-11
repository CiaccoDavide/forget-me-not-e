/**
 * Run: npx vite-node src/commands/registry.selftest.ts
 */
import en from "../../locales/en.json";
import {
  buildPaletteCommands,
  filterPaletteCommands,
  paletteCommandDefs,
} from "./registry";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const defs = paletteCommandDefs();
const ids = new Set<string>();
for (const d of defs) {
  assert(!ids.has(d.id), `duplicate id ${d.id}`);
  ids.add(d.id);
  const parts = d.titleKey.split(".");
  let cur: unknown = en;
  for (const p of parts) {
    assert(
      cur && typeof cur === "object" && p in (cur as object),
      `missing title key ${d.titleKey}`,
    );
    cur = (cur as Record<string, unknown>)[p];
  }
  assert(typeof cur === "string" && cur.trim(), `empty title ${d.titleKey}`);
}

const t = ((key: string) => {
  const parts = key.split(".");
  let cur: unknown = en;
  for (const p of parts) {
    cur = (cur as Record<string, unknown>)?.[p];
  }
  return typeof cur === "string" ? cur : key;
}) as unknown as import("i18next").TFunction;

const cmds = buildPaletteCommands(t, {
  hasOpenNote: true,
  zenMode: false,
  readableMode: false,
  sidebarCollapsed: false,
});
assert(cmds.length === defs.length, "all visible with note open");

const hidden = buildPaletteCommands(t, {
  hasOpenNote: false,
  zenMode: false,
  readableMode: false,
  sidebarCollapsed: false,
});
assert(
  hidden.every((c) => !c.id.startsWith("note.export")),
  "export hidden without note",
);

const hits = filterPaletteCommands(cmds, "zen");
assert(hits.some((h) => h.id === "view.zen"), "fuzzy zen");

console.log("commands/registry.selftest: ok");
