import { localVault } from "../vault/api";
import { isImageMediaPath } from "./usage";

const MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "image/bmp": "bmp",
  "application/pdf": "pdf",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/ogg": "ogg",
  "audio/flac": "flac",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "video/x-m4v": "m4v",
};

const DROP_NAME_RE =
  /\.(png|jpe?g|gif|webp|svg|bmp|pdf|wav|mp3|ogg|flac|m4a|txt|md|csv|json|zip|mp4|webm|mov|m4v|docx?|xlsx?|pptx?|epub)$/i;

export function isEditorDropFile(file: File): boolean {
  if (file.type.startsWith("image/")) return true;
  if (file.type.startsWith("audio/")) return true;
  if (file.type.startsWith("video/")) return true;
  if (file.type === "application/pdf") return true;
  return DROP_NAME_RE.test(file.name);
}

/** Ensure the File has an extension Rust can map from the suggested name. */
export function fileWithExt(file: File): File {
  const name = file.name?.trim() || "";
  if (/\.[a-z0-9]{2,8}$/i.test(name)) return file;
  const ext = MIME_EXT[file.type];
  if (!ext) return file;
  const base =
    name && name !== "image" && name !== "blob"
      ? name.replace(/\.$/, "")
      : file.type.startsWith("image/")
        ? "screenshot"
        : "attachment";
  return new File([file], `${base}.${ext}`, {
    type: file.type || undefined,
    lastModified: file.lastModified,
  });
}

/**
 * Optional width hint in image alt: `![caption|400](media/x.png)` (#125).
 * Trailing `|` + digits only; other tools see the full alt string harmlessly.
 */
export function parseImageAltWidth(raw: string | null | undefined): {
  alt: string;
  widthPx: number | null;
} {
  const text = (raw ?? "").trim();
  const m = /^(.*?)\|(\d{2,4})\s*$/.exec(text);
  if (!m) return { alt: text, widthPx: null };
  const widthPx = Number(m[2]);
  if (!Number.isFinite(widthPx) || widthPx < 16 || widthPx > 4000) {
    return { alt: text, widthPx: null };
  }
  return { alt: m[1].trim(), widthPx };
}

export function mediaAltFor(file: File, relativePath: string): string {
  const name = file.name?.trim() || "";
  if (name && !/^image\.(png|jpe?g|gif|webp)$/i.test(name) && name !== "blob") {
    return name.replace(/\.[^.]+$/, "") || name;
  }
  if (isImageMediaPath(relativePath) || file.type.startsWith("image/")) {
    return "screenshot";
  }
  return relativePath.split("/").pop() || "attachment";
}

export function mediaMarkdown(relativePath: string, alt: string): string {
  const snippet = isImageMediaPath(relativePath)
    ? `![${alt}](${relativePath})`
    : `[${alt}](${relativePath})`;
  return snippet.endsWith("\n") ? snippet : `${snippet}\n`;
}

export function appendMediaMarkdown(
  content: string,
  relativePath: string,
  alt: string,
): string {
  const snippet = mediaMarkdown(relativePath, alt).trimEnd();
  if (!content.trim()) return `${snippet}\n`;
  const needsGap = !content.endsWith("\n\n");
  const prefix = content.endsWith("\n") ? (needsGap ? "\n" : "") : "\n\n";
  return `${content}${prefix}${snippet}\n`;
}

export async function importMediaFile(file: File): Promise<{
  relativePath: string;
  alt: string;
  markdown: string;
}> {
  const prepared = fileWithExt(file);
  const buffer = new Uint8Array(await prepared.arrayBuffer());
  const relativePath = await localVault.importMedia(buffer, prepared.name);
  const alt = mediaAltFor(prepared, relativePath);
  return {
    relativePath,
    alt,
    markdown: mediaMarkdown(relativePath, alt),
  };
}
