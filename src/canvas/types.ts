export type CanvasPoint = [number, number];

export type CanvasViewport = {
  x: number;
  y: number;
  zoom: number;
};

export type CanvasGrid = {
  size: number;
  snap: boolean;
  visible: boolean;
};

export type CanvasStroke = {
  id: string;
  color: string;
  width: number;
  points: CanvasPoint[];
};

export type StickyColor =
  | "yellow"
  | "pink"
  | "blue"
  | "green"
  | "purple"
  | "orange";

export type CanvasStickyNode = {
  id: string;
  type: "sticky";
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  color: StickyColor;
};

export type CanvasEdge = {
  id: string;
  source: string;
  target: string;
  label: string;
};

export type CanvasDoc = {
  v: 1;
  viewport: CanvasViewport;
  grid: CanvasGrid;
  strokes: CanvasStroke[];
  nodes: CanvasStickyNode[];
  edges: CanvasEdge[];
};

export const STICKY_COLORS: StickyColor[] = [
  "yellow",
  "pink",
  "blue",
  "green",
  "purple",
  "orange",
];

export const STICKY_FILL: Record<StickyColor, string> = {
  yellow: "#f5e6a6",
  pink: "#f3c4d4",
  blue: "#c5d8f0",
  green: "#c8e6c9",
  purple: "#d7c6e8",
  orange: "#f5d0a9",
};

export function emptyCanvasDoc(): CanvasDoc {
  return {
    v: 1,
    viewport: { x: 0, y: 0, zoom: 1 },
    grid: { size: 24, snap: true, visible: true },
    strokes: [],
    nodes: [],
    edges: [],
  };
}

export function newId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}
