/** Weather map (#157): Web Mercator maths and tile bookkeeping. Pure. */

export const TILE = 256;
export const MIN_ZOOM = 3;
export const MAX_ZOOM = 7;
const MAX_LAT = 85.0511;

export type View = { lon: number; lat: number; zoom: number };

/** Longitude → 0..1 across the world. */
export function lonToUnit(lon: number): number {
  return (lon + 180) / 360;
}

/** Latitude → 0..1 from the north edge of the Mercator square. */
export function latToUnit(lat: number): number {
  const clamped = Math.max(-MAX_LAT, Math.min(MAX_LAT, lat));
  const s = Math.sin((clamped * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
}

export function unitToLon(x: number): number {
  return x * 360 - 180;
}

export function unitToLat(y: number): number {
  return (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
}

export function worldSize(zoom: number): number {
  return TILE * 2 ** zoom;
}

export function clampView(view: View): View {
  const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(view.zoom)));
  const lat = Math.max(-80, Math.min(80, view.lat));
  const lon = ((((view.lon + 180) % 360) + 360) % 360) - 180;
  return { lon, lat, zoom };
}

/** Screen position of a coordinate for a view centred in a w × h canvas. */
export function project(view: View, w: number, h: number, lon: number, lat: number): { x: number; y: number } {
  const size = worldSize(view.zoom);
  let dx = lonToUnit(lon) - lonToUnit(view.lon);
  // Take the short way round the date line.
  if (dx > 0.5) dx -= 1;
  else if (dx < -0.5) dx += 1;
  return {
    x: w / 2 + dx * size,
    y: h / 2 + (latToUnit(lat) - latToUnit(view.lat)) * size,
  };
}

export function unproject(view: View, w: number, h: number, x: number, y: number): { lon: number; lat: number } {
  const size = worldSize(view.zoom);
  const ux = lonToUnit(view.lon) + (x - w / 2) / size;
  const uy = latToUnit(view.lat) + (y - h / 2) / size;
  return { lon: unitToLon(((ux % 1) + 1) % 1), lat: unitToLat(Math.max(0, Math.min(1, uy))) };
}

/** Move the view by a number of screen pixels. */
export function panBy(view: View, dx: number, dy: number): View {
  const size = worldSize(view.zoom);
  const ux = lonToUnit(view.lon) - dx / size;
  const uy = latToUnit(view.lat) - dy / size;
  return clampView({ lon: unitToLon(((ux % 1) + 1) % 1), lat: unitToLat(Math.max(0, Math.min(1, uy))), zoom: view.zoom });
}

export type TileDraw = {
  z: number;
  x: number;
  y: number;
  /** Where to draw it, and how large, in canvas pixels. */
  sx: number;
  sy: number;
  size: number;
};

/**
 * Tiles covering the canvas. A layer whose deepest zoom is below the view's
 * is drawn from its deepest tiles, enlarged.
 */
export function visibleTiles(view: View, w: number, h: number, maxTileZoom: number): TileDraw[] {
  const z = Math.min(view.zoom, maxTileZoom);
  const n = 2 ** z;
  const size = TILE * 2 ** (view.zoom - z);
  const world = worldSize(view.zoom);
  const left = lonToUnit(view.lon) * world - w / 2;
  const top = latToUnit(view.lat) * world - h / 2;
  const out: TileDraw[] = [];
  const x0 = Math.floor(left / size);
  const x1 = Math.floor((left + w - 1) / size);
  const y0 = Math.max(0, Math.floor(top / size));
  const y1 = Math.min(n - 1, Math.floor((top + h - 1) / size));
  for (let ty = y0; ty <= y1; ty += 1) {
    for (let tx = x0; tx <= x1; tx += 1) {
      out.push({ z, x: ((tx % n) + n) % n, y: ty, sx: tx * size - left, sy: ty * size - top, size });
    }
  }
  return out;
}
