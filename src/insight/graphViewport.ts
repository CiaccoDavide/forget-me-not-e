/** SVG pan/zoom helpers for the Insight note graph (#95). */

export type GraphView = {
  scale: number;
  tx: number;
  ty: number;
};

export const GRAPH_VIEW_IDENTITY: GraphView = { scale: 1, tx: 0, ty: 0 };

export function clampScale(scale: number): number {
  return Math.min(4, Math.max(0.35, scale));
}

/** Map a pointer into viewBox coordinates. */
export function clientToSvg(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  size: { w: number; h: number },
): { x: number; y: number } {
  return {
    x: ((clientX - rect.left) / Math.max(rect.width, 1)) * size.w,
    y: ((clientY - rect.top) / Math.max(rect.height, 1)) * size.h,
  };
}

/** Inverse of `translate(tx,ty) scale(s)` on the graph layer. */
export function svgToGraph(
  sx: number,
  sy: number,
  view: GraphView,
): { x: number; y: number } {
  return {
    x: (sx - view.tx) / view.scale,
    y: (sy - view.ty) / view.scale,
  };
}

/** Zoom keeping the pivot (viewBox coords) under the cursor. */
export function zoomAt(
  view: GraphView,
  factor: number,
  pivotSx: number,
  pivotSy: number,
): GraphView {
  const gx = (pivotSx - view.tx) / view.scale;
  const gy = (pivotSy - view.ty) / view.scale;
  const scale = clampScale(view.scale * factor);
  return {
    scale,
    tx: pivotSx - gx * scale,
    ty: pivotSy - gy * scale,
  };
}

/** Center a graph-space point in the viewport. */
export function framePoint(
  view: GraphView,
  gx: number,
  gy: number,
  size: { w: number; h: number },
): GraphView {
  return {
    scale: view.scale,
    tx: size.w / 2 - gx * view.scale,
    ty: size.h / 2 - gy * view.scale,
  };
}
