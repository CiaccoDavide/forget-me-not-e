/**
 * Run: npx --yes vite-node src/weather/map/map.selftest.ts
 * Weather map (#157): projection, tiles, timeline, colour scales, TopoJSON.
 */
import { axisIndex, colorFor, formatValue, legend, legendUnit, sampleGrid, toCelsius } from "./field";
import {
  MAX_ZOOM,
  MIN_ZOOM,
  clampView,
  latToUnit,
  lonToUnit,
  panBy,
  project,
  unitToLat,
  unitToLon,
  unproject,
  visibleTiles,
} from "./projection";
import {
  MAP_LAYERS,
  buildTimeline,
  nowIndex,
  relativeLabel,
  satelliteFor,
  satelliteTimes,
} from "./timeline";
import { decodeArcs, ringsOf, type Topology } from "./topo";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;

// --- projection round-trips and known points
assert(near(lonToUnit(-180), 0) && near(lonToUnit(0), 0.5) && near(lonToUnit(180), 1), "longitude spans 0..1");
assert(near(latToUnit(0), 0.5) && latToUnit(60) < 0.5 && latToUnit(-60) > 0.5, "north is up");
for (const lat of [-70, -12.5, 0, 45.4642, 80]) assert(near(unitToLat(latToUnit(lat)), lat, 1e-6), `lat ${lat} round-trips`);
for (const lon of [-179, -75, 0, 9.19, 140.7]) assert(near(unitToLon(lonToUnit(lon)), lon, 1e-9), `lon ${lon} round-trips`);

const view = { lon: 9.19, lat: 45.46, zoom: 6 };
const centre = project(view, 800, 500, 9.19, 45.46);
assert(near(centre.x, 400) && near(centre.y, 250), "the view centre lands mid-canvas");
const back = unproject(view, 800, 500, 620, 130);
const again = project(view, 800, 500, back.lon, back.lat);
assert(near(again.x, 620, 1e-3) && near(again.y, 130, 1e-3), "unproject inverts project");
// Across the date line the short way is taken.
const dl = project({ lon: 179, lat: 0, zoom: 4 }, 800, 500, -179, 0);
assert(dl.x > 400 && dl.x < 500, "points just past the date line stay next to the centre");

// --- view limits and panning
assert(clampView({ lon: 200, lat: 89, zoom: 12 }).zoom === MAX_ZOOM, "zoom is capped");
assert(clampView({ lon: 0, lat: 0, zoom: 0 }).zoom === MIN_ZOOM, "zoom has a floor");
assert(near(clampView({ lon: 190, lat: 0, zoom: 5 }).lon, -170), "longitude wraps");
const panned = panBy(view, -100, 0);
assert(panned.lon > view.lon && near(panned.lat, view.lat, 1e-6), "dragging left moves the view east");
const p2 = project(panned, 800, 500, view.lon, view.lat);
assert(near(p2.x, 300, 1e-3), "…by exactly the dragged distance");

// --- tiles: cover the canvas, valid indexes, enlarged above a layer's max zoom
const tiles = visibleTiles(view, 800, 500, 7);
assert(tiles.length > 0 && tiles.every((t) => t.z === 6 && t.size === 256), "native tiles at the view zoom");
assert(tiles.every((t) => t.x >= 0 && t.x < 64 && t.y >= 0 && t.y < 64), "tile indexes in range");
const minX = Math.min(...tiles.map((t) => t.sx));
const maxX = Math.max(...tiles.map((t) => t.sx + t.size));
const minY = Math.min(...tiles.map((t) => t.sy));
const maxY = Math.max(...tiles.map((t) => t.sy + t.size));
assert(minX <= 0 && maxX >= 800 && minY <= 0 && maxY >= 500, "tiles cover the whole canvas");
const coarse = visibleTiles({ ...view, zoom: 7 }, 800, 500, 6);
assert(coarse.every((t) => t.z === 6 && t.size === 512), "a zoom-6 layer is drawn enlarged at zoom 7");
const wrap = visibleTiles({ lon: 179.5, lat: 0, zoom: 3 }, 800, 500, 7);
assert(wrap.every((t) => t.x >= 0 && t.x < 8) && new Set(wrap.map((t) => t.x)).has(0), "tiles wrap at the date line");

// --- satellites by longitude
assert(satelliteFor(-122) === "sat-goes-west", "US west coast");
assert(satelliteFor(-74) === "sat-goes-east" && satelliteFor(-46) === "sat-goes-east", "Americas east");
assert(satelliteFor(139.7) === "sat-himawari" && satelliteFor(151) === "sat-himawari", "East Asia and Australia");
assert(satelliteFor(9.19) === null && satelliteFor(31) === null && satelliteFor(77) === null, "no satellite for Europe, Africa, India");
assert(satelliteFor(-178) === "sat-himawari" || satelliteFor(-178) === "sat-goes-west", "date line is covered");

const now = 1_794_400_000;
const sat = satelliteTimes(now);
assert(sat.length === 9 && sat.every((t) => t % 600 === 0), "satellite frames sit on 10-minute marks");
assert(sat[8]! <= now - 40 * 60 && sat[8]! > now - 60 * 60 - 1, "newest frame allows for the publishing lag");
assert(sat.every((t, i) => i === 0 || t - sat[i - 1]! === 1200), "20 minutes apart");

// --- timeline: observed first, then model frames after the last observed one
const hour = 3600;
const gridTimes = Array.from({ length: 51 }, (_, i) => Math.floor(now / hour) * hour + (i - 3) * hour);
const radarTimes = Array.from({ length: 13 }, (_, i) => Math.floor(now / 600) * 600 - (12 - i) * 600);
const input = { radarTimes, satelliteTimes: sat, gridTimes, now };

const precip = buildTimeline("precipitation", input);
assert(precip.slice(0, 13).every((f) => f.source === "radar"), "radar frames come first");
assert(precip.slice(13).every((f) => f.source === "grid" && f.time > now), "then model frames for the future only");
assert(precip.every((f, i) => i === 0 || f.time > precip[i - 1]!.time), "strictly increasing times");
assert(precip[precip.length - 1]!.time - now > 40 * hour, "reaches two days ahead");
assert(precip.filter((f) => f.source === "grid").every((f) => gridTimes[f.gridIndex] === f.time), "grid frames point at their time step");

const clouds = buildTimeline("clouds", input);
assert(clouds[0]!.source === "satellite" && clouds.some((f) => f.source === "grid"), "clouds: satellite then model");
// Satellite images are published late: "now" is still the newest image, not a model frame.
assert(clouds[nowIndex(clouds, now)]!.source === "satellite" && clouds[nowIndex(clouds, now)]!.time === sat[8], "now is the newest satellite image");
assert(clouds.filter((f) => f.source === "grid").every((f) => f.time > now), "model frames start after now");
const cloudsNoSat = buildTimeline("clouds", { ...input, satelliteTimes: [] });
assert(cloudsNoSat.length === 51 && cloudsNoSat.every((f) => f.source === "grid"), "without a satellite, the model covers the past hours too");
assert(cloudsNoSat.some((f) => f.time < now), "…so the timeline still starts in the past");
assert(buildTimeline("precipitation", { ...input, radarTimes: [] }).length === 51, "radar down: model only");
assert(buildTimeline("temperature", input).length === 51 && buildTimeline("wind", input).length === 51, "model-only layers");
assert(buildTimeline("temperature", { radarTimes: [], satelliteTimes: [], gridTimes: [], now }).length === 0, "nothing loaded, no frames");

// "Now" is the newest frame that is not in the future.
const ni = nowIndex(precip, now);
assert(precip[ni]!.time <= now && precip[ni + 1]!.time > now, "now sits between past and future frames");
assert(precip[ni]!.source === "radar", "…on the last radar frame");
assert(nowIndex([], now) === 0 && nowIndex(precip, 0) === 0, "safe on empty or all-future timelines");
assert(relativeLabel(now + 60, now) === "" && relativeLabel(now + 3 * hour, now) === "+3:00", "relative labels ahead");
assert(relativeLabel(now - 80 * 60, now) === "−1:20", "relative labels behind");

// --- grid sampling
const g = [0, 10, 20, 30]; // 2 × 2
assert(sampleGrid(g, 2, 2, 0, 0) === 0 && sampleGrid(g, 2, 2, 1, 1) === 30, "corners are exact");
assert(near(sampleGrid(g, 2, 2, 0.5, 0.5)!, 15), "centre is the mean");
assert(near(sampleGrid(g, 2, 2, 0, 0.25)!, 2.5), "linear along a row");
assert(sampleGrid(g, 2, 2, -0.1, 0) === null && sampleGrid(g, 2, 2, 0, 1.01) === null, "outside the grid is empty");
assert(sampleGrid([0, null, 20, 30], 2, 2, 0.5, 0.5) === null, "missing data stays missing");
assert(near(axisIndex([50, 48.9, 47.8], 48.9), 1) && near(axisIndex([5, 6.6, 8.2], 5.8), 0.5), "axis index, both directions");

// --- colour scales: transparent when there is nothing, darker as values grow
const lum = (c: number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
assert(colorFor("precipitation", 0)[3] === 0 && colorFor("clouds", 0)[3] === 0, "dry and clear are transparent");
for (const layer of ["precipitation", "wind"] as const) {
  const values = layer === "precipitation" ? [0.3, 1, 2.5, 5, 10, 25] : [10, 25, 45, 70, 100];
  const ls = values.map((v) => lum(colorFor(layer, v)));
  assert(ls.every((l, i) => i === 0 || l < ls[i - 1]!), `${layer}: luminance falls as the value rises`);
  const as = values.map((v) => colorFor(layer, v)[3]);
  assert(as.every((a, i) => i === 0 || a >= as[i - 1]!), `${layer}: opacity never drops`);
}
assert(colorFor("temperature", -30)[2] > colorFor("temperature", -30)[0], "cold is blue");
assert(colorFor("temperature", 45)[0] > colorFor("temperature", 45)[2], "hot is red");
assert(colorFor("precipitation", 1000)[3] <= 1, "values beyond the scale clamp");
assert(near(toCelsius(50, "fahrenheit"), 10) && toCelsius(10, "celsius") === 10, "scale is always read in °C");
for (const layer of MAP_LAYERS) {
  assert(legend(layer, "celsius").length >= 3 && legendUnit(layer, "celsius").length > 0, `${layer} has a legend with a unit`);
}
assert(legend("temperature", "fahrenheit").some((e) => e.label === "32"), "legend follows the units");
assert(formatValue("wind", 100, "fahrenheit") === "62 mph" && formatValue("clouds", 49.6, "celsius") === "50%", "values as text");

// --- TopoJSON: delta-decoded arcs, rings stitched forwards and backwards
const topo: Topology = {
  transform: { scale: [1, 1], translate: [0, 0] },
  // A square 0,0 → 10,10 split into two arcs.
  arcs: [
    [[0, 0], [10, 0], [0, 10]],
    [[0, 0], [0, 10], [10, 0]],
  ],
  objects: { land: { type: "Polygon", arcs: [[0, ~1]] } },
};
const arcs = decodeArcs(topo);
assert(arcs.length === 2 && arcs[0]!.length === 6, "arcs decoded");
assert(near(arcs[0]![2]!, lonToUnit(10)) && near(arcs[0]![5]!, latToUnit(10), 1e-6), "deltas accumulate");
const rings = ringsOf(topo, "land", arcs);
assert(rings.length === 1 && rings[0]!.length === 10, "ring stitched without repeating the joint");
assert(near(rings[0]![0]!, rings[0]![8]!) && near(rings[0]![1]!, rings[0]![9]!), "ring closes on its start");
assert(ringsOf(topo, "missing", arcs).length === 0, "unknown object is empty");

console.log("weather map selftest ok");
