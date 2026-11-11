/**
 * Weather map (#157): which frames a layer has, where they come from, and
 * where "now" sits among them. Pure.
 */

export type MapLayer = "precipitation" | "clouds" | "temperature" | "wind";
export const MAP_LAYERS: readonly MapLayer[] = ["precipitation", "clouds", "temperature", "wind"];

export type SatelliteId = "sat-goes-west" | "sat-goes-east" | "sat-himawari";

/** Sub-satellite longitudes; a satellite is used within 45° of its own. */
const SATELLITES: { id: SatelliteId; lon: number }[] = [
  { id: "sat-goes-west", lon: -137 },
  { id: "sat-goes-east", lon: -75.2 },
  { id: "sat-himawari", lon: 140.7 },
];
const SATELLITE_REACH = 45;

/** The geostationary satellite that sees this longitude well, if any. */
export function satelliteFor(lon: number): SatelliteId | null {
  let best: SatelliteId | null = null;
  let bestD = Infinity;
  for (const s of SATELLITES) {
    const d = Math.abs(((lon - s.lon + 540) % 360) - 180);
    if (d < bestD) {
      bestD = d;
      best = s.id;
    }
  }
  return bestD <= SATELLITE_REACH ? best : null;
}

const SAT_STEP = 20 * 60;
const SAT_LAG = 40 * 60;
const SAT_FRAMES = 9;

/** Satellite frame times (unix s): every 20 min over ~3 h, allowing for the publishing lag. */
export function satelliteTimes(nowSec: number): number[] {
  const latest = Math.floor((nowSec - SAT_LAG) / SAT_STEP) * SAT_STEP;
  return Array.from({ length: SAT_FRAMES }, (_, i) => latest - (SAT_FRAMES - 1 - i) * SAT_STEP);
}

export type Frame = {
  /** Unix seconds. */
  time: number;
  source: "radar" | "satellite" | "grid";
  /** Index into the forecast grid's time axis, for grid frames. */
  gridIndex: number;
};

export type TimelineInput = {
  radarTimes: readonly number[];
  satelliteTimes: readonly number[];
  gridTimes: readonly number[];
  /** Unix seconds; model frames only take over after this once there are observed frames. */
  now: number;
};

/**
 * Observed frames first (radar or satellite), then forecast-grid frames for
 * the future, so "now" is the newest observation even when it is published
 * with a delay. Layers without an observed source use the grid throughout,
 * including its few past hours.
 */
export function buildTimeline(layer: MapLayer, input: TimelineInput): Frame[] {
  const observed: Frame[] =
    layer === "precipitation"
      ? input.radarTimes.map((time) => ({ time, source: "radar" as const, gridIndex: -1 }))
      : layer === "clouds"
        ? input.satelliteTimes.map((time) => ({ time, source: "satellite" as const, gridIndex: -1 }))
        : [];
  observed.sort((a, b) => a.time - b.time);
  const after =
    observed.length > 0 ? Math.max(observed[observed.length - 1]!.time, input.now) : -Infinity;
  const model: Frame[] = [];
  input.gridTimes.forEach((time, gridIndex) => {
    if (time > after) model.push({ time, source: "grid", gridIndex });
  });
  return [...observed, ...model];
}

/** The frame showing the present: the latest one not in the future. */
export function nowIndex(frames: readonly Frame[], nowSec: number): number {
  let idx = 0;
  for (let i = 0; i < frames.length; i += 1) {
    if (frames[i]!.time <= nowSec) idx = i;
  }
  return idx;
}

/** Hours from now, rounded to the minute: "-1:20", "+3:00", or "" within 5 min. */
export function relativeLabel(time: number, nowSec: number): string {
  const diff = Math.round((time - nowSec) / 60);
  if (Math.abs(diff) < 5) return "";
  const abs = Math.abs(diff);
  return `${diff < 0 ? "−" : "+"}${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, "0")}`;
}
