import type { MediaEntry } from "../vault/types";
import { localVault } from "../vault/api";

/** Count notes that mention each media path (substring match). */
export async function mediaUsageCounts(
  media: MediaEntry[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  for (const item of media) counts.set(item.path, 0);

  const notes = await localVault.listNotes();
  for (const note of notes) {
    try {
      const body = await localVault.readNote(note.path);
      for (const item of media) {
        if (body.includes(item.path) || body.includes(item.name)) {
          counts.set(item.path, (counts.get(item.path) ?? 0) + 1);
        }
      }
    } catch {
      // skip
    }
  }
  return counts;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|svg|bmp)$/i;
const AUDIO_EXT_RE = /\.(wav|mp3|ogg|flac|m4a)$/i;

export function isImageMediaPath(path: string): boolean {
  return IMAGE_EXT_RE.test(path);
}

export function isAudioMediaPath(path: string): boolean {
  return AUDIO_EXT_RE.test(path);
}

export function appendImageMarkdown(
  content: string,
  relativePath: string,
  alt: string,
): string {
  const snippet = isImageMediaPath(relativePath)
    ? `![${alt}](${relativePath})`
    : `[${alt}](${relativePath})`;
  if (!content.trim()) return `${snippet}\n`;
  const needsGap = !content.endsWith("\n\n");
  const prefix = content.endsWith("\n") ? (needsGap ? "\n" : "") : "\n\n";
  return `${content}${prefix}${snippet}\n`;
}
