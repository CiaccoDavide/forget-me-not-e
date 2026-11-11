/**
 * Parse user-entered latitude/longitude for Weather places (#169).
 */

export type ParsedCoords = {
  latitude: number;
  longitude: number;
};

export type ParseCoordsError =
  | "empty"
  | "invalid"
  | "lat-range"
  | "lon-range";

export type ParseCoordsResult =
  | { ok: true; value: ParsedCoords }
  | { ok: false; error: ParseCoordsError };

function stripDegreeJunk(s: string): string {
  return s
    .replace(/°/g, " ")
    .replace(/\b(north|south|east|west)\b/gi, (m) => m[0]!.toUpperCase())
    .replace(/,/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Apply N/S/E/W hemisphere letters to a signed number. */
function applyHemisphere(n: number, hemi: string | undefined): number | null {
  if (!hemi) return n;
  const h = hemi.toUpperCase();
  if (h === "S" || h === "W") return -Math.abs(n);
  if (h === "N" || h === "E") return Math.abs(n);
  return null;
}

/**
 * Accepts:
 * - `45.4642, 9.1900`
 * - `45.4642 9.1900`
 * - `45.46° N, 9.19° E`
 * - separate lat/lon fields already numeric
 */
export function parseCoordPair(raw: string): ParseCoordsResult {
  const text = stripDegreeJunk(raw);
  if (!text) return { ok: false, error: "empty" };

  const hemiPair =
    /^([+-]?\d+(?:\.\d+)?)\s*([NSns])?\s+[+,]?\s*([+-]?\d+(?:\.\d+)?)\s*([EWew])?$/.exec(
      text,
    );
  if (!hemiPair) return { ok: false, error: "invalid" };

  const latN = Number(hemiPair[1]);
  const lonN = Number(hemiPair[3]);
  if (!Number.isFinite(latN) || !Number.isFinite(lonN)) {
    return { ok: false, error: "invalid" };
  }
  const latitude = applyHemisphere(latN, hemiPair[2]);
  const longitude = applyHemisphere(lonN, hemiPair[4]);
  if (latitude == null || longitude == null) {
    return { ok: false, error: "invalid" };
  }
  if (latitude < -90 || latitude > 90) return { ok: false, error: "lat-range" };
  if (longitude < -180 || longitude > 180) {
    return { ok: false, error: "lon-range" };
  }
  return { ok: true, value: { latitude, longitude } };
}

/** Validate a single decimal degree field. */
export function parseCoordNumber(
  raw: string,
  kind: "lat" | "lon",
): { ok: true; value: number } | { ok: false; error: ParseCoordsError } {
  const text = raw.trim().replace(/°/g, "");
  if (!text) return { ok: false, error: "empty" };
  const n = Number(text);
  if (!Number.isFinite(n)) return { ok: false, error: "invalid" };
  if (kind === "lat" && (n < -90 || n > 90)) {
    return { ok: false, error: "lat-range" };
  }
  if (kind === "lon" && (n < -180 || n > 180)) {
    return { ok: false, error: "lon-range" };
  }
  return { ok: true, value: n };
}

/** Default display label when the user leaves the name blank. */
export function formatCoordsLabel(latitude: number, longitude: number): string {
  const lat = latitude.toFixed(4);
  const lon = longitude.toFixed(4);
  return `${lat}, ${lon}`;
}
