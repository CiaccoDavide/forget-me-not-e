/**
 * Meeting transcript timestamps: `[mm:ss]` / `[h:mm:ss]` ↔ seek seconds (#118).
 */

export type TranscriptSegment = {
  startMs: number;
  endMs?: number;
  text: string;
};

/** Match leading `[m:ss]`, `[mm:ss]`, or `[h:mm:ss]` (optional hours). */
export const TIMESTAMP_TOKEN_RE =
  /\[(\d{1,2}):([0-5]\d)(?::([0-5]\d))?\]/g;

export function parseTimestampToken(token: string): number | null {
  const m = token.trim().match(/^\[(\d{1,2}):([0-5]\d)(?::([0-5]\d))?\]$/);
  if (!m) return null;
  if (m[3] != null) {
    const h = Number(m[1]);
    const min = Number(m[2]);
    const sec = Number(m[3]);
    return h * 3600 + min * 60 + sec;
  }
  const min = Number(m[1]);
  const sec = Number(m[2]);
  return min * 60 + sec;
}

/** Format milliseconds as `[mm:ss]` (< 1h) or `[h:mm:ss]`. */
export function formatTimestampBracket(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const ss = String(s).padStart(2, "0");
  if (h > 0) return `[${h}:${String(m).padStart(2, "0")}:${ss}]`;
  return `[${String(m).padStart(2, "0")}:${ss}]`;
}

/** One markdown line per segment: `[mm:ss] text`. */
export function segmentsToTranscriptMarkdown(
  segments: TranscriptSegment[],
): string {
  const lines: string[] = [];
  for (const seg of segments) {
    const text = seg.text.trim();
    if (!text) continue;
    lines.push(`${formatTimestampBracket(seg.startMs)} ${text}`);
  }
  return lines.join("\n\n");
}

/**
 * Wrap `[mm:ss]` tokens in HTML text nodes as seek buttons.
 * Skips inside `a`, `code`, `pre`, `button`, `audio`, `video`.
 */
export function decorateTranscriptTimestamps(root: ParentNode): number {
  const skip = new Set(["A", "CODE", "PRE", "BUTTON", "AUDIO", "VIDEO", "SCRIPT"]);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let node = walker.nextNode();
  while (node) {
    const parent = node.parentElement;
    if (
      parent &&
      !skip.has(parent.tagName) &&
      !parent.closest("a, code, pre, button, audio, video, .transcript-ts")
    ) {
      const value = node.nodeValue ?? "";
      TIMESTAMP_TOKEN_RE.lastIndex = 0;
      if (TIMESTAMP_TOKEN_RE.test(value)) textNodes.push(node as Text);
    }
    node = walker.nextNode();
  }

  let count = 0;
  for (const textNode of textNodes) {
    const value = textNode.nodeValue ?? "";
    TIMESTAMP_TOKEN_RE.lastIndex = 0;
    if (!TIMESTAMP_TOKEN_RE.test(value)) continue;
    TIMESTAMP_TOKEN_RE.lastIndex = 0;

    const frag = document.createDocumentFragment();
    let last = 0;
    let match: RegExpExecArray | null;
    while ((match = TIMESTAMP_TOKEN_RE.exec(value)) !== null) {
      const token = match[0];
      const sec = parseTimestampToken(token);
      if (sec == null) continue;
      if (match.index > last) {
        frag.appendChild(document.createTextNode(value.slice(last, match.index)));
      }
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "transcript-ts";
      btn.setAttribute("data-seek-sec", String(sec));
      btn.setAttribute("aria-label", `Seek audio to ${token.slice(1, -1)}`);
      btn.textContent = token;
      frag.appendChild(btn);
      last = match.index + token.length;
      count += 1;
    }
    if (last < value.length) {
      frag.appendChild(document.createTextNode(value.slice(last)));
    }
    textNode.parentNode?.replaceChild(frag, textNode);
  }
  return count;
}

/** Find the nearest preceding `.preview-audio` in the preview root. */
export function findSeekAudio(
  from: Element,
  root: ParentNode,
): HTMLAudioElement | null {
  const wrap = from.closest(".preview-audio-wrap, .markdown-preview, .markdown-chunk");
  const scope = wrap ?? root;
  const all = Array.from(scope.querySelectorAll("audio.preview-audio"));
  if (all.length === 0) {
    return root.querySelector("audio.preview-audio");
  }
  // Prefer the last audio that appears before this timestamp in document order.
  let best: HTMLAudioElement | null = null;
  for (const audio of all) {
    const pos = audio.compareDocumentPosition(from);
    if (pos & Node.DOCUMENT_POSITION_FOLLOWING) {
      best = audio as HTMLAudioElement;
    } else if (!best) {
      best = audio as HTMLAudioElement;
    }
  }
  return best;
}

export function seekPreviewAudio(audio: HTMLAudioElement, seconds: number): void {
  const t = Math.max(0, seconds);
  const apply = () => {
    try {
      audio.currentTime = t;
      void audio.play();
    } catch {
      /* autoplay / seek race */
    }
  };
  if (audio.readyState >= 1) apply();
  else audio.addEventListener("loadedmetadata", apply, { once: true });
}
