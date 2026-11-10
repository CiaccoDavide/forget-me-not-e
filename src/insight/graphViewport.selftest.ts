/**
 * Run: npx vite-node src/insight/graphViewport.selftest.ts
 */
import {
  GRAPH_VIEW_IDENTITY,
  clampScale,
  clientToSvg,
  framePoint,
  svgToGraph,
  zoomAt,
} from "./graphViewport";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}
function near(a: number, b: number, eps = 1e-6): boolean {
  return Math.abs(a - b) < eps;
}

assert(clampScale(0.1) === 0.35, "min scale");
assert(clampScale(9) === 4, "max scale");
assert(clampScale(1.5) === 1.5, "mid scale");

const rect = { left: 10, top: 20, width: 200, height: 100 };
const size = { w: 400, h: 200 };
const mid = clientToSvg(110, 70, rect, size);
assert(near(mid.x, 200) && near(mid.y, 100), "client mid → svg mid");

const id = GRAPH_VIEW_IDENTITY;
const g0 = svgToGraph(50, 80, id);
assert(near(g0.x, 50) && near(g0.y, 80), "identity svg→graph");

const z = zoomAt(id, 2, 100, 100);
assert(near(z.scale, 2), "zoom scale");
const back = svgToGraph(100, 100, z);
assert(near(back.x, 100) && near(back.y, 100), "pivot stays fixed in graph space");
const z2 = zoomAt({ scale: 1, tx: 20, ty: 10 }, 2, 100, 100);
const gBefore = svgToGraph(100, 100, { scale: 1, tx: 20, ty: 10 });
const gAfter = svgToGraph(100, 100, z2);
assert(near(gBefore.x, gAfter.x) && near(gBefore.y, gAfter.y), "pivot with offset");

const framed = framePoint({ scale: 1, tx: 0, ty: 0 }, 40, 60, size);
assert(near(framed.tx, 200 - 40) && near(framed.ty, 100 - 60), "frame centers point");

console.log("graphViewport.selftest: ok");
