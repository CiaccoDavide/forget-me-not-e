/**
 * Pure helpers for the on-disk capture queue (#144).
 * Persist lives in Rust (`capture_queue`); this classifies deep links and shapes items.
 */

export type CaptureKind = "text" | "url" | "clipLink";

export type CaptureQueued = {
  id: string;
  kind: CaptureKind;
  /** Text body, http(s) URL, or full `forgetmenote://clip?…` link. */
  body: string;
  title?: string;
  createdAt: string;
};

const MAX_BODY = 200_000;

/** Classify an incoming deep-link / share payload into a queue item (or reject). */
export function classifyCaptureInput(
  raw: string,
  opts?: { title?: string; now?: Date; id?: string },
): CaptureQueued | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_BODY) return null;

  const now = opts?.now ?? new Date();
  const createdAt = now.toISOString();
  const id = opts?.id ?? `c-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const title = opts?.title?.trim() || undefined;

  if (/^forgetmenote:/i.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      if (u.protocol !== "forgetmenote:") return null;
      const host = u.hostname.toLowerCase();
      if (host === "clip") {
        return { id, kind: "clipLink", body: trimmed, title, createdAt };
      }
      if (host === "capture") {
        const text = (u.searchParams.get("text") ?? "").trim();
        if (!text || text.length > MAX_BODY) return null;
        const t = (u.searchParams.get("title") ?? title)?.trim() || undefined;
        return { id, kind: "text", body: text, title: t, createdAt };
      }
      return null;
    } catch {
      return null;
    }
  }

  if (/^https?:\/\//i.test(trimmed) && !/\s/.test(trimmed)) {
    return { id, kind: "url", body: trimmed, title, createdAt };
  }

  return { id, kind: "text", body: trimmed, title, createdAt };
}

/** Stable order: oldest first (FIFO). */
export function sortCaptureQueue(items: CaptureQueued[]): CaptureQueued[] {
  return [...items].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

export function formatQueuedUrlAsMarkdown(item: CaptureQueued): string {
  if (item.kind !== "url") return item.body;
  const label = item.title?.trim() || item.body;
  return `[${label}](${item.body})`;
}
