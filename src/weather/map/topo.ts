/**
 * Weather map (#157): decode the bundled Natural Earth TopoJSON into
 * Mercator unit coordinates (0..1), ready to stroke or fill on a canvas.
 * Pure; no dependency on a TopoJSON library.
 */
import { latToUnit, lonToUnit } from "./projection";

type Geometry =
  | { type: "Polygon"; arcs: number[][] }
  | { type: "MultiPolygon"; arcs: number[][][] }
  | { type: "GeometryCollection"; geometries: Geometry[] };

export type Topology = {
  arcs: number[][][];
  transform?: { scale: [number, number]; translate: [number, number] };
  objects: Record<string, Geometry>;
};

/** One polyline as [x0, y0, x1, y1, …] in unit coordinates. */
export type Line = Float32Array;

export function decodeArcs(topology: Topology): Line[] {
  const [sx, sy] = topology.transform?.scale ?? [1, 1];
  const [tx, ty] = topology.transform?.translate ?? [0, 0];
  return topology.arcs.map((arc) => {
    const out = new Float32Array(arc.length * 2);
    let x = 0;
    let y = 0;
    arc.forEach((p, i) => {
      // Quantised arcs are delta-encoded.
      x += p[0]!;
      y += p[1]!;
      out[i * 2] = lonToUnit(x * sx + tx);
      out[i * 2 + 1] = latToUnit(y * sy + ty);
    });
    return out;
  });
}

/** Closed rings of an object (land), stitched from its arcs. */
export function ringsOf(topology: Topology, objectName: string, arcs: Line[]): Line[] {
  const rings: Line[] = [];
  const stitch = (ring: number[]) => {
    const pts: number[] = [];
    for (const ref of ring) {
      const arc = arcs[ref < 0 ? ~ref : ref];
      if (!arc) continue;
      const n = arc.length / 2;
      // Skip the first point of each following arc: it repeats the joint.
      for (let k = pts.length === 0 ? 0 : 1; k < n; k += 1) {
        const i = ref < 0 ? n - 1 - k : k;
        pts.push(arc[i * 2]!, arc[i * 2 + 1]!);
      }
    }
    if (pts.length >= 6) rings.push(Float32Array.from(pts));
  };
  const walk = (g: Geometry | undefined) => {
    if (!g) return;
    if (g.type === "GeometryCollection") g.geometries.forEach(walk);
    else if (g.type === "Polygon") g.arcs.forEach(stitch);
    else g.arcs.forEach((poly) => poly.forEach(stitch));
  };
  walk(topology.objects[objectName]);
  return rings;
}
