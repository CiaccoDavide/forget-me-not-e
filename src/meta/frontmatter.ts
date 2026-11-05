import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import type { NoteMeta } from "./types";

const FM_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

function normalizeTagList(raw: unknown): string[] {
  if (raw == null) return [];
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(/[, ]+/).filter(Boolean)
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const label = String(item).trim();
    if (!label) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(label);
  }
  return out;
}

export function parseFrontmatter(markdown: string): {
  meta: NoteMeta;
  body: string;
} {
  const match = markdown.match(FM_RE);
  if (!match) {
    return {
      meta: { tags: [], category: null, extra: {} },
      body: markdown,
    };
  }

  let data: Record<string, unknown> = {};
  try {
    const parsed = parseYaml(match[1]);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      data = parsed as Record<string, unknown>;
    }
  } catch {
    data = {};
  }

  const tags = normalizeTagList(data.tags ?? data.tag);
  const categoryRaw = data.category;
  const category =
    categoryRaw == null || String(categoryRaw).trim() === ""
      ? null
      : String(categoryRaw).trim();

  const extra = { ...data };
  delete extra.tags;
  delete extra.tag;
  delete extra.category;

  return {
    meta: { tags, category, extra },
    body: markdown.slice(match[0].length),
  };
}

export function setFrontmatter(
  markdown: string,
  patch: { tags?: string[]; category?: string | null },
): string {
  const { meta, body } = parseFrontmatter(markdown);
  const tags = patch.tags !== undefined ? normalizeTagList(patch.tags) : meta.tags;
  const category =
    patch.category !== undefined
      ? patch.category && patch.category.trim()
        ? patch.category.trim()
        : null
      : meta.category;

  const data: Record<string, unknown> = { ...meta.extra };
  if (tags.length > 0) data.tags = tags;
  else delete data.tags;
  if (category) data.category = category;
  else delete data.category;

  const keys = Object.keys(data);
  if (keys.length === 0) {
    return body.replace(/^\r?\n/, "");
  }

  const yaml = stringifyYaml(data, { lineWidth: 0 }).trimEnd();
  return `---\n${yaml}\n---\n${body.replace(/^\r?\n/, "")}`;
}

export function tagKey(label: string): string {
  return label.trim().toLowerCase();
}
