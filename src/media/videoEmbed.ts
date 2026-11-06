/** Local video paths and allowlisted remote embed URL builders (no oEmbed). */

const LOCAL_VIDEO_RE = /\.(mp4|webm|mov|m4v)(?:[?#].*)?$/i;

export function isLocalVideoPath(path: string): boolean {
  return LOCAL_VIDEO_RE.test(path.replace(/\\/g, "/"));
}

export type RemoteVideoEmbed = {
  embedUrl: string;
  title: string;
  provider: "youtube" | "vimeo" | "loom";
};

function youtubeId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  if (host === "youtu.be") {
    const id = url.pathname.split("/").filter(Boolean)[0];
    return id && /^[\w-]{6,}$/.test(id) ? id : null;
  }
  if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
    if (url.pathname.startsWith("/embed/")) {
      const id = url.pathname.slice("/embed/".length).split("/")[0];
      return id && /^[\w-]{6,}$/.test(id) ? id : null;
    }
    if (url.pathname.startsWith("/shorts/")) {
      const id = url.pathname.slice("/shorts/".length).split("/")[0];
      return id && /^[\w-]{6,}$/.test(id) ? id : null;
    }
    const v = url.searchParams.get("v");
    return v && /^[\w-]{6,}$/.test(v) ? v : null;
  }
  return null;
}

function vimeoId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  if (host !== "vimeo.com" && host !== "player.vimeo.com") return null;
  if (host === "player.vimeo.com") {
    const id = url.pathname.replace(/^\/video\//, "").split("/")[0];
    return id && /^\d+$/.test(id) ? id : null;
  }
  const parts = url.pathname.split("/").filter(Boolean);
  // /123456789 or /channels/…/123 or /groups/…/videos/123
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    if (/^\d+$/.test(parts[i]!)) return parts[i]!;
  }
  return null;
}

function loomId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  if (host !== "loom.com") return null;
  const m = url.pathname.match(/^\/(?:share|embed)\/([a-zA-Z0-9]+)/);
  return m?.[1] ?? null;
}

/** Parse a watch/share URL into a privacy-friendly embed URL, or null. */
export function remoteVideoEmbed(href: string): RemoteVideoEmbed | null {
  let url: URL;
  try {
    url = new URL(href.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;

  const yt = youtubeId(url);
  if (yt) {
    return {
      provider: "youtube",
      embedUrl: `https://www.youtube-nocookie.com/embed/${yt}`,
      title: "YouTube",
    };
  }
  const vim = vimeoId(url);
  if (vim) {
    return {
      provider: "vimeo",
      embedUrl: `https://player.vimeo.com/video/${vim}`,
      title: "Vimeo",
    };
  }
  const loom = loomId(url);
  if (loom) {
    return {
      provider: "loom",
      embedUrl: `https://www.loom.com/embed/${loom}`,
      title: "Loom",
    };
  }
  return null;
}

/** True when clipboard/paste text is a single allowlisted video URL. */
export function isRemoteVideoUrl(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  return remoteVideoEmbed(trimmed) != null;
}

export function markdownForRemoteVideoUrl(url: string): string {
  const embed = remoteVideoEmbed(url.trim());
  const title = embed?.title ?? "Video";
  return `[${title}](${url.trim()})\n`;
}
