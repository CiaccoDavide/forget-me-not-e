/**
 * Run: npx vite-node src/app/changelog.selftest.ts
 * What's new: skipped on first run, platform-tagged entries filtered (#203).
 */
import {
  entryAppliesTo,
  filterGroupsForPlatform,
  parseChangelog,
  whatsNewPlan,
} from "./changelog";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const md = `# Changelog
## [Unreleased]
- next
## [1.3.0] — 2026-11-20
### Fixed
- Android: phone fix
- Desktop: collapsed sidebar menu
- Everyone gets this
## [1.2.0] — 2026-11-01
- older
`;
const sections = parseChangelog(md);

// First run (nothing recorded): no modal, but remember this version.
{
  const plan = whatsNewPlan(sections, null, "1.3.0");
  assert(plan.sections.length === 0 && plan.markSeen === "1.3.0", JSON.stringify(plan));
}
// Same version again: nothing.
assert(whatsNewPlan(sections, "1.3.0", "1.3.0").sections.length === 0, "seen");
// Upgrade: the releases since the last seen one, shown once.
{
  const plan = whatsNewPlan(sections, "1.2.0", "1.3.0");
  assert(plan.sections.map((s) => s.version).join() === "1.3.0", JSON.stringify(plan));
  assert(plan.markSeen === null, "marked on dismiss, not up front");
}

// Platform tags.
assert(entryAppliesTo("Android: phone fix", "android"), "android on android");
assert(!entryAppliesTo("Android: phone fix", "macos"), "android hidden on mac");
assert(!entryAppliesTo("Desktop: collapsed sidebar", "android"), "desktop hidden on phone");
assert(entryAppliesTo("Desktop: collapsed sidebar", "windows"), "desktop on windows");
assert(entryAppliesTo("macOS: dock", "macos") && !entryAppliesTo("macOS: dock", "linux"), "macos");
assert(entryAppliesTo("Phone shell: single pane", "ios"), "phone prefix → mobile");
assert(!entryAppliesTo("Phone shell: single pane", "linux"), "phone prefix hidden on desktop");
assert(entryAppliesTo("Sidebar: something", "android"), "untagged → everyone");
assert(entryAppliesTo("Android: x", "unknown"), "unknown platform shows all");

const groups = filterGroupsForPlatform(
  [
    { title: "Fixed", items: ["Desktop: a"] },
    { title: "Added", items: ["Android: b", "c"] },
  ],
  "android",
);
assert(groups.length === 1 && groups[0].items.join() === "Android: b,c", JSON.stringify(groups));

console.log("changelog.selftest: ok");
