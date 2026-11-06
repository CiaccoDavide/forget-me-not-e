export { CanvasBoard } from "./CanvasBoard";
export {
  canvasFenceStub,
  findCanvasFence,
  hasCanvasFence,
  parseCanvasDoc,
  replaceCanvasFence,
  splitCanvasBlocks,
  type CanvasPreviewSegment,
} from "./parse";
export {
  snap,
  stringifyCanvasDoc,
  templateBlank,
  templateMatrix2x2,
  templateStickyCluster,
} from "./serialize";
export {
  emptyCanvasDoc,
  newId,
  STICKY_COLORS,
  STICKY_FILL,
  type CanvasDoc,
  type CanvasEdge,
  type CanvasGrid,
  type CanvasStickyNode,
  type CanvasStroke,
  type StickyColor,
} from "./types";
