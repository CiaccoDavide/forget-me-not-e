import type { CanvasDoc } from "./types";
import { emptyCanvasDoc, newId } from "./types";

export function stringifyCanvasDoc(doc: CanvasDoc): string {
  return JSON.stringify(doc, null, 2);
}

export function templateBlank(): CanvasDoc {
  return emptyCanvasDoc();
}

export function templateStickyCluster(): CanvasDoc {
  const doc = emptyCanvasDoc();
  const g = doc.grid.size;
  const colors = ["yellow", "pink", "blue"] as const;
  const labels = ["Idea A", "Idea B", "Idea C"];
  doc.nodes = labels.map((text, i) => ({
    id: newId("n"),
    type: "sticky" as const,
    x: snap(120 + i * 220, g),
    y: snap(140, g),
    w: 180,
    h: 120,
    text,
    color: colors[i],
  }));
  return doc;
}

export function templateMatrix2x2(): CanvasDoc {
  const doc = emptyCanvasDoc();
  const g = doc.grid.size;
  const cells: { text: string; x: number; y: number; color: CanvasDoc["nodes"][0]["color"] }[] = [
    { text: "Q1", x: 80, y: 80, color: "blue" },
    { text: "Q2", x: 300, y: 80, color: "green" },
    { text: "Q3", x: 80, y: 280, color: "yellow" },
    { text: "Q4", x: 300, y: 280, color: "orange" },
  ];
  doc.nodes = cells.map((c) => ({
    id: newId("n"),
    type: "sticky" as const,
    x: snap(c.x, g),
    y: snap(c.y, g),
    w: 200,
    h: 160,
    text: c.text,
    color: c.color,
  }));
  return doc;
}

export function snap(value: number, size: number): number {
  if (size <= 0) return value;
  return Math.round(value / size) * size;
}
