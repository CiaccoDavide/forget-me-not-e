import {
  emptyCanvasDoc,
  STICKY_COLORS,
  type CanvasDoc,
  type CanvasEdge,
  type CanvasStickyNode,
  type CanvasStroke,
  type StickyColor,
} from "./types";

const FENCE_RE =
  /^```tmn-canvas[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gm;

export type CanvasFenceHit = {
  start: number;
  end: number;
  body: string;
  doc: CanvasDoc;
};

function asNumber(v: unknown, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function asBool(v: unknown, fallback: boolean): boolean {
  return typeof v === "boolean" ? v : fallback;
}

function asString(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function normalizeColor(v: unknown): StickyColor {
  const s = asString(v, "yellow");
  return (STICKY_COLORS as string[]).includes(s)
    ? (s as StickyColor)
    : "yellow";
}

function normalizeStroke(raw: unknown): CanvasStroke | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const id = asString(o.id);
  if (!id) return null;
  const pointsRaw = Array.isArray(o.points) ? o.points : [];
  const points: [number, number][] = [];
  for (const p of pointsRaw) {
    if (
      Array.isArray(p) &&
      p.length >= 2 &&
      typeof p[0] === "number" &&
      typeof p[1] === "number"
    ) {
      points.push([p[0], p[1]]);
    }
  }
  return {
    id,
    color: asString(o.color, "#1a1f2a"),
    width: Math.max(1, asNumber(o.width, 2)),
    points,
  };
}

function normalizeNode(raw: unknown): CanvasStickyNode | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const id = asString(o.id);
  if (!id) return null;
  return {
    id,
    type: "sticky",
    x: asNumber(o.x, 0),
    y: asNumber(o.y, 0),
    w: Math.max(80, asNumber(o.w, 180)),
    h: Math.max(60, asNumber(o.h, 120)),
    text: asString(o.text),
    color: normalizeColor(o.color),
  };
}

function normalizeEdge(raw: unknown): CanvasEdge | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const id = asString(o.id);
  const source = asString(o.source);
  const target = asString(o.target);
  if (!id || !source || !target) return null;
  return {
    id,
    source,
    target,
    label: asString(o.label),
  };
}

export function parseCanvasDoc(raw: string): CanvasDoc {
  const base = emptyCanvasDoc();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.trim() || "{}");
  } catch {
    return base;
  }
  if (!parsed || typeof parsed !== "object") return base;
  const o = parsed as Record<string, unknown>;
  const vp =
    o.viewport && typeof o.viewport === "object"
      ? (o.viewport as Record<string, unknown>)
      : {};
  const grid =
    o.grid && typeof o.grid === "object"
      ? (o.grid as Record<string, unknown>)
      : {};
  const strokes = Array.isArray(o.strokes)
    ? o.strokes.map(normalizeStroke).filter((s): s is CanvasStroke => !!s)
    : [];
  const nodes = Array.isArray(o.nodes)
    ? o.nodes.map(normalizeNode).filter((n): n is CanvasStickyNode => !!n)
    : [];
  const edges = Array.isArray(o.edges)
    ? o.edges.map(normalizeEdge).filter((e): e is CanvasEdge => !!e)
    : [];
  return {
    v: 1,
    viewport: {
      x: asNumber(vp.x, 0),
      y: asNumber(vp.y, 0),
      zoom: Math.min(2.5, Math.max(0.2, asNumber(vp.zoom, 1))),
    },
    grid: {
      size: Math.min(96, Math.max(8, asNumber(grid.size, 24))),
      snap: asBool(grid.snap, true),
      visible: asBool(grid.visible, true),
    },
    strokes,
    nodes,
    edges,
  };
}

export function findCanvasFence(markdown: string): CanvasFenceHit | null {
  const re = new RegExp(FENCE_RE.source, "gm");
  const match = re.exec(markdown);
  if (!match) return null;
  const body = match[1] ?? "";
  return {
    start: match.index,
    end: match.index + match[0].length,
    body,
    doc: parseCanvasDoc(body),
  };
}

export function hasCanvasFence(markdown: string): boolean {
  return findCanvasFence(markdown) !== null;
}

export type CanvasPreviewSegment =
  | { type: "markdown"; text: string }
  | { type: "canvas" };

/** Split markdown around every ```tmn-canvas fence (body discarded for preview card). */
export function splitCanvasBlocks(markdown: string): CanvasPreviewSegment[] {
  const segments: CanvasPreviewSegment[] = [];
  const re = new RegExp(FENCE_RE.source, "gm");
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(markdown))) {
    if (match.index > last) {
      segments.push({
        type: "markdown",
        text: markdown.slice(last, match.index),
      });
    }
    segments.push({ type: "canvas" });
    last = match.index + match[0].length;
  }
  if (last < markdown.length) {
    segments.push({ type: "markdown", text: markdown.slice(last) });
  }
  if (segments.length === 0) {
    segments.push({ type: "markdown", text: markdown });
  }
  return segments;
}

export function canvasFenceStub(doc = emptyCanvasDoc()): string {
  const json = JSON.stringify(doc, null, 2);
  return `\`\`\`tmn-canvas\n${json}\n\`\`\`\n`;
}

/** Replace first tmn-canvas fence body, or append a new fence if missing. */
export function replaceCanvasFence(
  markdown: string,
  doc: CanvasDoc,
): string {
  const json = JSON.stringify(doc, null, 2);
  const fence = `\`\`\`tmn-canvas\n${json}\n\`\`\``;
  const hit = findCanvasFence(markdown);
  if (!hit) {
    const trimmed = markdown.trimEnd();
    return trimmed ? `${trimmed}\n\n${fence}\n` : `${fence}\n`;
  }
  return (
    markdown.slice(0, hit.start) + fence + markdown.slice(hit.end)
  );
}
