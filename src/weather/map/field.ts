/**
 * Weather map (#157): forecast-grid sampling and colour scales. Pure.
 * Scales run light → dark (ColorBrewer families that stay readable with
 * colour-vision deficiencies) and always come with a legend.
 */
import type { MapLayer } from "./timeline";

export type Rgba = [number, number, number, number];
type Stop = { at: number; color: Rgba };

/** Bilinear sample at fractional row / column; null outside or where data is missing. */
export function sampleGrid(
  values: readonly (number | null)[],
  rows: number,
  cols: number,
  row: number,
  col: number,
): number | null {
  if (!(row >= 0 && col >= 0 && row <= rows - 1 && col <= cols - 1)) return null;
  const r0 = Math.min(rows - 2, Math.floor(row));
  const c0 = Math.min(cols - 2, Math.floor(col));
  const fr = row - r0;
  const fc = col - c0;
  const a = values[r0 * cols + c0];
  const b = values[r0 * cols + c0 + 1];
  const c = values[(r0 + 1) * cols + c0];
  const d = values[(r0 + 1) * cols + c0 + 1];
  if (a == null || b == null || c == null || d == null) return null;
  return a * (1 - fr) * (1 - fc) + b * (1 - fr) * fc + c * fr * (1 - fc) + d * fr * fc;
}

/** Fractional index of `v` on an evenly spaced axis (ascending or descending). */
export function axisIndex(axis: readonly number[], v: number): number {
  if (axis.length < 2) return -1;
  const step = axis[1]! - axis[0]!;
  return (v - axis[0]!) / step;
}

// mm per hour.
const PRECIPITATION: Stop[] = [
  { at: 0.1, color: [199, 233, 180, 0.0] },
  { at: 0.3, color: [199, 233, 180, 0.6] },
  { at: 1, color: [127, 205, 187, 0.72] },
  { at: 2.5, color: [65, 182, 196, 0.8] },
  { at: 5, color: [29, 145, 192, 0.86] },
  { at: 10, color: [34, 94, 168, 0.9] },
  { at: 25, color: [12, 44, 132, 0.94] },
];
// Percent of sky covered: one grey, more opaque as it fills in.
const CLOUDS: Stop[] = [
  { at: 10, color: [150, 158, 168, 0.0] },
  { at: 40, color: [150, 158, 168, 0.3] },
  { at: 70, color: [150, 158, 168, 0.55] },
  { at: 100, color: [150, 158, 168, 0.8] },
];
// Degrees Celsius.
const TEMPERATURE: Stop[] = [
  { at: -20, color: [49, 54, 149, 0.62] },
  { at: -10, color: [69, 117, 180, 0.62] },
  { at: 0, color: [171, 217, 233, 0.62] },
  { at: 10, color: [255, 255, 191, 0.62] },
  { at: 20, color: [253, 174, 97, 0.62] },
  { at: 30, color: [215, 48, 39, 0.62] },
  { at: 40, color: [165, 0, 38, 0.62] },
];
// km/h.
const WIND: Stop[] = [
  { at: 0, color: [224, 236, 244, 0.0] },
  { at: 10, color: [191, 211, 230, 0.45] },
  { at: 25, color: [158, 188, 218, 0.6] },
  { at: 45, color: [140, 150, 198, 0.72] },
  { at: 70, color: [136, 86, 167, 0.82] },
  { at: 100, color: [129, 15, 124, 0.9] },
];

const SCALES: Record<MapLayer, Stop[]> = {
  precipitation: PRECIPITATION,
  clouds: CLOUDS,
  temperature: TEMPERATURE,
  wind: WIND,
};

/** Colour for a value in the scale's own unit (mm/h, %, °C, km/h). */
export function colorFor(layer: MapLayer, value: number): Rgba {
  const stops = SCALES[layer];
  if (value <= stops[0]!.at) return stops[0]!.color;
  for (let i = 1; i < stops.length; i += 1) {
    const hi = stops[i]!;
    if (value <= hi.at) {
      const lo = stops[i - 1]!;
      const k = (value - lo.at) / (hi.at - lo.at);
      return [
        lo.color[0] + (hi.color[0] - lo.color[0]) * k,
        lo.color[1] + (hi.color[1] - lo.color[1]) * k,
        lo.color[2] + (hi.color[2] - lo.color[2]) * k,
        lo.color[3] + (hi.color[3] - lo.color[3]) * k,
      ];
    }
  }
  return stops[stops.length - 1]!.color;
}

export function toCelsius(value: number, units: string): number {
  return units === "fahrenheit" ? ((value - 32) * 5) / 9 : value;
}

export type LegendEntry = { color: string; label: string };

/** Swatches and labels for the layer, in the user's units. */
export function legend(layer: MapLayer, units: string): LegendEntry[] {
  const imperial = units === "fahrenheit";
  return SCALES[layer]
    .filter((s) => s.color[3] > 0)
    .map((s) => {
      const [r, g, b] = s.color;
      let label: string;
      if (layer === "precipitation") label = imperial ? (s.at / 25.4).toFixed(2) : String(s.at);
      else if (layer === "temperature") label = String(imperial ? Math.round((s.at * 9) / 5 + 32) : s.at);
      else if (layer === "wind") label = String(imperial ? Math.round(s.at * 0.621371) : s.at);
      else label = String(s.at);
      return { color: `rgb(${r}, ${g}, ${b})`, label };
    });
}

export function legendUnit(layer: MapLayer, units: string): string {
  const imperial = units === "fahrenheit";
  if (layer === "precipitation") return imperial ? "in/h" : "mm/h";
  if (layer === "temperature") return imperial ? "°F" : "°C";
  if (layer === "wind") return imperial ? "mph" : "km/h";
  return "%";
}

/** A grid value as text in the user's units, for the "at your place" line. */
export function formatValue(layer: MapLayer, value: number, units: string): string {
  const imperial = units === "fahrenheit";
  if (layer === "precipitation") {
    return imperial ? `${(value / 25.4).toFixed(2)} in/h` : `${value.toFixed(1)} mm/h`;
  }
  if (layer === "temperature") return `${Math.round(value)}${imperial ? "°F" : "°C"}`;
  if (layer === "wind") return imperial ? `${Math.round(value * 0.621371)} mph` : `${Math.round(value)} km/h`;
  return `${Math.round(value)}%`;
}
