/**
 * Run: npx vite-node src/app/briefSections.selftest.ts
 */
import {
  BRIEF_SECTION_IDS,
  briefSectionColumn,
  defaultBriefLayout,
  moveBriefSection,
  resolveBriefLayout,
  setBriefSectionVisible,
  visibleBriefSectionIds,
} from "./briefSections";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const def = defaultBriefLayout();
assert(def.sections.length === BRIEF_SECTION_IDS.length, "default count");
assert(def.sections[0]?.id === "weather", "default starts weather");
assert(def.sections.every((s) => s.visible), "all visible by default");
assert(def.hideEmpty === false, "hideEmpty off by default");

const resolved = resolveBriefLayout({
  sections: [
    { id: "overdue", visible: false },
    { id: "weather", visible: true },
    { id: "nope" as "weather", visible: true },
  ],
  hideEmpty: true,
});
assert(resolved.hideEmpty === true, "hideEmpty");
assert(resolved.sections[0]?.id === "overdue", "keeps stored order first");
assert(resolved.sections.find((s) => s.id === "overdue")?.visible === false, "hidden");
assert(
  resolved.sections.map((s) => s.id).includes("funfact"),
  "appends missing registry ids",
);
assert(resolved.sections.length === BRIEF_SECTION_IDS.length, "full registry");

let layout = defaultBriefLayout();
layout = moveBriefSection(layout, "weather", 1);
assert(layout.sections[0]?.id === "funfact", "move down");
assert(layout.sections[1]?.id === "weather", "weather second");
layout = setBriefSectionVisible(layout, "weather", false);
assert(visibleBriefSectionIds(layout).includes("weather") === false, "toggle");

assert(briefSectionColumn("weather") === "full", "weather spans");
assert(briefSectionColumn("headlines") === "full", "headlines spans");
assert(briefSectionColumn("overdue") === "primary", "overdue primary");
assert(briefSectionColumn("funfact") === "secondary", "funfact secondary");

console.log("briefSections.selftest: ok");
