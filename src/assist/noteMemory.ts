/** Cap for note-scoped Assist memory (UTF-8 bytes). */
export const MEMORY_CAP_BYTES = 4096;

export function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** Truncate to at most `maxBytes` without splitting a UTF-8 code point. */
export function truncateMemory(text: string, maxBytes = MEMORY_CAP_BYTES): {
  text: string;
  truncated: boolean;
} {
  const encoded = new TextEncoder().encode(text);
  if (encoded.length <= maxBytes) {
    return { text, truncated: false };
  }
  let end = maxBytes;
  const decoder = new TextDecoder();
  while (end > 0) {
    try {
      const slice = encoded.slice(0, end);
      const decoded = decoder.decode(slice);
      // Reject if we cut mid-sequence (replacement char from incomplete trail).
      if (utf8ByteLength(decoded) <= maxBytes) {
        return { text: decoded.replace(/\uFFFD$/u, ""), truncated: true };
      }
    } catch {
      // continue
    }
    end -= 1;
  }
  return { text: "", truncated: true };
}

export function formatMemoryInject(memory: string): string | null {
  const trimmed = memory.trim();
  if (!trimmed) return null;
  return `### Note memory (local)\n${trimmed}`;
}
