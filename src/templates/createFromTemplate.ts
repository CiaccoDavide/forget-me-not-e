/**
 * Render a vault template then create the note (#116).
 */
import { dayKey, parseDayKey } from "../calendar/dates";
import { getAppConfig } from "../app/config";
import { localVault, readSettings } from "../vault/api";
import {
  normalizeNoteTemplates,
  type NoteEntry,
  type NoteTemplateEntry,
  type VaultSettings,
} from "../vault/types";
import { renderTemplate, type TemplateContext } from "./render";

export type TemplatePurpose =
  | "note"
  | "daily"
  | "weekly"
  | "quickCapture"
  | "clipping";

export function purposeTemplateId(
  settings: VaultSettings,
  purpose: TemplatePurpose,
): string | null {
  const { templates, defaultId } = normalizeNoteTemplates(settings);
  const pick = (id: string | null | undefined) => {
    const t = id?.trim();
    if (!t) return null;
    return templates.some((x) => x.id === t) ? t : null;
  };
  switch (purpose) {
    case "daily":
      return pick(settings.dailyNoteTemplateId) ?? defaultId;
    case "weekly":
      return pick(settings.weeklyNoteTemplateId) ?? defaultId;
    case "quickCapture":
      return pick(settings.quickCaptureTemplateId) ?? defaultId;
    case "clipping":
      return pick(settings.clippingTemplateId) ?? defaultId;
    default:
      return defaultId;
  }
}

export function templateBodyById(
  templates: NoteTemplateEntry[],
  id: string | null,
): string {
  if (id) {
    const hit = templates.find((t) => t.id === id);
    if (hit?.body.trim()) return hit.body;
  }
  return templates[0]?.body?.trim() ? templates[0]!.body : "# {{title}}\n\n";
}

export async function createNoteFromTemplate(opts: {
  path: string;
  purpose?: TemplatePurpose;
  /** Override template id (slash menu). */
  templateId?: string | null;
  /** Anchor day for Daily notes (`YYYY-MM-DD`); defaults to today. */
  dayKey?: string;
  title?: string;
  clipboard?: string;
  selection?: string;
}): Promise<{ entry: NoteEntry; cursorOffset: number | null }> {
  const settings = await readSettings();
  const { templates } = normalizeNoteTemplates(settings);
  const purpose = opts.purpose ?? "note";
  const templateId =
    opts.templateId?.trim() || purposeTemplateId(settings, purpose);
  const rawBody = templateBodyById(templates, templateId);
  const stem =
    opts.title ??
    opts.path
      .replace(/\\/g, "/")
      .split("/")
      .pop()
      ?.replace(/\.md$/i, "") ??
    "Untitled";
  const anchor = opts.dayKey
    ? parseDayKey(opts.dayKey)
    : parseDayKey(dayKey(new Date()));
  let locale = "en";
  try {
    locale = (await getAppConfig()).uiLocale || "en";
  } catch {
    /* ignore */
  }
  const ctx: TemplateContext = {
    title: stem,
    date: anchor,
    now: new Date(),
    locale,
    clipboard: opts.clipboard,
    selection: opts.selection,
  };
  const rendered = renderTemplate(rawBody, ctx);
  const entry = await localVault.createNote(
    opts.path,
    templateId,
    rendered.text,
  );
  return { entry, cursorOffset: rendered.cursorOffset };
}
