/**
 * Morning brief section registry (#126).
 * Add a section: append to `BRIEF_SECTION_IDS` + titleKey, render in MorningBrief,
 * and document in docs/agents/working.md.
 */

export const BRIEF_SECTION_IDS = [
  "weather",
  "funfact",
  "onThisDay",
  "rediscover",
  "overdue",
  "todayEvents",
  "pins",
  "dailies",
  "headlines",
  "priorities",
] as const;

export type BriefSectionId = (typeof BRIEF_SECTION_IDS)[number];

export type BriefSectionPref = { id: BriefSectionId; visible: boolean };

export type BriefLayoutPrefs = {
  sections: BriefSectionPref[];
  hideEmpty: boolean;
};

const ID_SET = new Set<string>(BRIEF_SECTION_IDS);

export function isBriefSectionId(id: string): id is BriefSectionId {
  return ID_SET.has(id);
}

/** Default order matches the pre-#126 Morning brief stack. */
export function defaultBriefLayout(): BriefLayoutPrefs {
  return {
    sections: BRIEF_SECTION_IDS.map((id) => ({ id, visible: true })),
    hideEmpty: false,
  };
}

/**
 * Merge stored prefs with the registry: unknown ids dropped, new ids appended
 * visible at the end so existing users keep today’s layout.
 */
export function resolveBriefLayout(
  stored: Partial<BriefLayoutPrefs> | null | undefined,
): BriefLayoutPrefs {
  const base = defaultBriefLayout();
  if (!stored) return base;
  const hideEmpty = stored.hideEmpty === true;
  const seen = new Set<BriefSectionId>();
  const sections: BriefSectionPref[] = [];
  for (const row of stored.sections ?? []) {
    if (!row || typeof row.id !== "string" || !isBriefSectionId(row.id)) continue;
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    sections.push({ id: row.id, visible: row.visible !== false });
  }
  for (const id of BRIEF_SECTION_IDS) {
    if (seen.has(id)) continue;
    sections.push({ id, visible: true });
  }
  return { sections, hideEmpty };
}

export function visibleBriefSectionIds(
  layout: BriefLayoutPrefs,
): BriefSectionId[] {
  return layout.sections.filter((s) => s.visible).map((s) => s.id);
}

export function moveBriefSection(
  layout: BriefLayoutPrefs,
  id: BriefSectionId,
  dir: -1 | 1,
): BriefLayoutPrefs {
  const sections = layout.sections.slice();
  const i = sections.findIndex((s) => s.id === id);
  if (i < 0) return layout;
  const j = i + dir;
  if (j < 0 || j >= sections.length) return layout;
  const tmp = sections[i]!;
  sections[i] = sections[j]!;
  sections[j] = tmp;
  return { ...layout, sections };
}

export function setBriefSectionVisible(
  layout: BriefLayoutPrefs,
  id: BriefSectionId,
  visible: boolean,
): BriefLayoutPrefs {
  return {
    ...layout,
    sections: layout.sections.map((s) =>
      s.id === id ? { ...s, visible } : s,
    ),
  };
}

/** Wide layout: these sections span both columns (#165). */
export const BRIEF_FULL_WIDTH = new Set<BriefSectionId>([
  "weather",
  "headlines",
]);

/** Which sections sit in the wide-layout “primary” (left) column. */
export const BRIEF_PRIMARY_COLUMN = new Set<BriefSectionId>([
  "overdue",
  "todayEvents",
  "pins",
  "dailies",
  "priorities",
]);

export type BriefSectionColumn = "primary" | "secondary" | "full";

export function briefSectionColumn(id: BriefSectionId): BriefSectionColumn {
  if (BRIEF_FULL_WIDTH.has(id)) return "full";
  return BRIEF_PRIMARY_COLUMN.has(id) ? "primary" : "secondary";
}
