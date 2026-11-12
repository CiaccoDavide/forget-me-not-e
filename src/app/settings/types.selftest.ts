/** Settings tab map (#177). */
import { SETTINGS_SECTION_TAB, SETTINGS_TABS, type SettingsSectionId } from "./types";

const sections = Object.keys(SETTINGS_SECTION_TAB) as SettingsSectionId[];
const tabIds = new Set(SETTINGS_TABS.map((t) => t.id));

if (sections.length < 20) {
  throw new Error(`expected ≥20 settings sections, got ${sections.length}`);
}

for (const id of sections) {
  const tab = SETTINGS_SECTION_TAB[id];
  if (!tabIds.has(tab)) {
    throw new Error(`section ${id} maps to unknown tab ${tab}`);
  }
}

for (const tab of SETTINGS_TABS) {
  const used = sections.some((id) => SETTINGS_SECTION_TAB[id] === tab.id);
  if (!used) throw new Error(`tab ${tab.id} has no sections`);
}

if (SETTINGS_SECTION_TAB.language !== "appearance") {
  throw new Error("language should sit under Appearance");
}
if (SETTINGS_SECTION_TAB.dictation !== "voice" || SETTINGS_SECTION_TAB.readAloud !== "voice") {
  throw new Error("dictation/readAloud should sit under Voice");
}
if (SETTINGS_SECTION_TAB.capture !== "system" || SETTINGS_SECTION_TAB.onboarding !== "system") {
  throw new Error("capture/onboarding should sit under System");
}
if (SETTINGS_SECTION_TAB.commands !== "ai" || SETTINGS_SECTION_TAB.board !== "board") {
  throw new Error("commands→AI, board→Board");
}

console.log("ok   src/app/settings/types.selftest.ts");
