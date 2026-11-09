import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  addEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type OnMoveEnd,
  type XYPosition,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  ArrowLeft,
  Eraser,
  Grid3x3,
  Hand,
  MousePointer2,
  PenLine,
  Plus,
  StickyNote,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useTranslation } from "react-i18next";
import { IconBtn } from "../ui/IconBtn";
import { ToolbarMenu } from "../ui/ToolbarMenu";
import "./canvasBoard.css";
import { findCanvasFence, replaceCanvasFence } from "./parse";
import {
  snap,
  templateBlank,
  templateMatrix2x2,
  templateStickyCluster,
} from "./serialize";
import { StickyNode, type StickyNodeData } from "./StickyNode";
import {
  emptyCanvasDoc,
  newId,
  type CanvasDoc,
  type CanvasStroke,
  type StickyColor,
} from "./types";

export type BoardTool = "select" | "pen" | "eraser" | "sticky" | "connect" | "pan";

type Props = {
  markdown: string;
  onMarkdownChange: (next: string) => void;
  onClose: () => void;
  saveDebounceMs?: number;
};

const nodeTypes = { sticky: StickyNode };

function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function strokeHit(
  stroke: CanvasStroke,
  x: number,
  y: number,
  threshold: number,
): boolean {
  const pts = stroke.points;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    if (distToSegment(x, y, ax, ay, bx, by) <= threshold) return true;
  }
  if (pts.length === 1) {
    return Math.hypot(x - pts[0][0], y - pts[0][1]) <= threshold;
  }
  return false;
}

function docToFlow(
  doc: CanvasDoc,
  handlers: {
    connectMode: boolean;
    onTextChange: (id: string, text: string) => void;
    onColorChange: (id: string, color: StickyColor) => void;
  },
): { nodes: Node[]; edges: Edge[] } {
  const nodes: Node[] = doc.nodes.map((n) => ({
    id: n.id,
    type: "sticky",
    position: { x: n.x, y: n.y },
    style: { width: n.w, height: n.h },
    data: {
      text: n.text,
      color: n.color,
      connectMode: handlers.connectMode,
      onTextChange: handlers.onTextChange,
      onColorChange: handlers.onColorChange,
    } satisfies StickyNodeData,
  }));
  const edges: Edge[] = doc.edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    label: e.label || undefined,
  }));
  return { nodes, edges };
}

function flowToDoc(
  base: CanvasDoc,
  nodes: Node[],
  edges: Edge[],
  strokes: CanvasStroke[],
): CanvasDoc {
  return {
    ...base,
    strokes,
    nodes: nodes.map((n) => {
      const d = n.data as StickyNodeData;
      const w =
        typeof n.style?.width === "number"
          ? n.style.width
          : Number.parseFloat(String(n.style?.width ?? 180)) || 180;
      const h =
        typeof n.style?.height === "number"
          ? n.style.height
          : Number.parseFloat(String(n.style?.height ?? 120)) || 120;
      return {
        id: n.id,
        type: "sticky" as const,
        x: n.position.x,
        y: n.position.y,
        w,
        h,
        text: d?.text ?? "",
        color: d?.color ?? "yellow",
      };
    }),
    edges: edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      label: typeof e.label === "string" ? e.label : "",
    })),
  };
}

function CanvasBoardInner({
  markdown,
  onMarkdownChange,
  onClose,
  saveDebounceMs = 400,
}: Props) {
  const { t } = useTranslation();
  const { screenToFlowPosition, getViewport, setViewport } = useReactFlow();
  const initial = useMemo(
    () => findCanvasFence(markdown)?.doc ?? emptyCanvasDoc(),
    // only seed once per mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [tool, setTool] = useState<BoardTool>("select");
  const [grid, setGrid] = useState(initial.grid);
  const [strokes, setStrokes] = useState<CanvasStroke[]>(initial.strokes);
  const [viewport, setVp] = useState(initial.viewport);
  const drawingRef = useRef<CanvasStroke | null>(null);
  const skipEmit = useRef(true);

  const onTextChange = useCallback((id: string, text: string) => {
    setNodes((prev) =>
      prev.map((n) =>
        n.id === id
          ? { ...n, data: { ...(n.data as StickyNodeData), text } }
          : n,
      ),
    );
  }, []);

  const onColorChange = useCallback((id: string, color: StickyColor) => {
    setNodes((prev) =>
      prev.map((n) =>
        n.id === id
          ? { ...n, data: { ...(n.data as StickyNodeData), color } }
          : n,
      ),
    );
  }, []);

  const seeded = useMemo(
    () =>
      docToFlow(initial, {
        connectMode: false,
        onTextChange,
        onColorChange,
      }),
    [initial, onTextChange, onColorChange],
  );

  const [nodes, setNodes, onNodesChange] = useNodesState(seeded.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(seeded.edges);

  useEffect(() => {
    setNodes((prev) =>
      prev.map((n) => ({
        ...n,
        data: {
          ...(n.data as StickyNodeData),
          connectMode: tool === "connect",
          onTextChange,
          onColorChange,
        },
      })),
    );
  }, [tool, onTextChange, onColorChange, setNodes]);

  useEffect(() => {
    void setViewport(
      { x: viewport.x, y: viewport.y, zoom: viewport.zoom },
      { duration: 0 },
    );
    const tmr = window.setTimeout(() => {
      skipEmit.current = false;
    }, 50);
    return () => window.clearTimeout(tmr);
    // mount only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const markdownRef = useRef(markdown);
  markdownRef.current = markdown;

  const emitDoc = useCallback(
    (next: CanvasDoc) => {
      if (skipEmit.current) return;
      onMarkdownChange(replaceCanvasFence(markdownRef.current, next));
    },
    [onMarkdownChange],
  );

  const latestRef = useRef({
    nodes,
    edges,
    strokes,
    grid,
    viewport,
  });
  latestRef.current = { nodes, edges, strokes, grid, viewport };

  useEffect(() => {
    if (skipEmit.current) return;
    const id = window.setTimeout(() => {
      const cur = latestRef.current;
      const base: CanvasDoc = {
        v: 1,
        viewport: cur.viewport,
        grid: cur.grid,
        strokes: cur.strokes,
        nodes: [],
        edges: [],
      };
      emitDoc(flowToDoc(base, cur.nodes, cur.edges, cur.strokes));
    }, saveDebounceMs);
    return () => window.clearTimeout(id);
  }, [nodes, edges, strokes, grid, viewport, saveDebounceMs, emitDoc]);

  const onConnect = useCallback(
    (connection: Connection) => {
      setEdges((eds) =>
        addEdge(
          {
            ...connection,
            id: newId("e"),
          },
          eds,
        ),
      );
    },
    [setEdges],
  );

  const addStickyAt = useCallback(
    (pos: XYPosition) => {
      const g = grid.size;
      const x = grid.snap ? snap(pos.x, g) : pos.x;
      const y = grid.snap ? snap(pos.y, g) : pos.y;
      const id = newId("n");
      setNodes((prev) => [
        ...prev,
        {
          id,
          type: "sticky",
          position: { x, y },
          style: { width: 180, height: 120 },
          data: {
            text: "",
            color: "yellow",
            connectMode: tool === "connect",
            onTextChange,
            onColorChange,
          } satisfies StickyNodeData,
        },
      ]);
    },
    [grid, tool, onTextChange, onColorChange, setNodes],
  );

  const onPaneClick = useCallback(
    (e: React.MouseEvent) => {
      if (tool !== "sticky") return;
      const pos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      addStickyAt(pos);
      setTool("select");
    },
    [tool, screenToFlowPosition, addStickyAt],
  );

  const onMoveEnd: OnMoveEnd = useCallback((_e, vp) => {
    setVp({ x: vp.x, y: vp.y, zoom: vp.zoom });
  }, []);

  const applyTemplate = useCallback(
    (doc: CanvasDoc) => {
      const flow = docToFlow(doc, {
        connectMode: tool === "connect",
        onTextChange,
        onColorChange,
      });
      setNodes(flow.nodes);
      setEdges(flow.edges);
      setStrokes(doc.strokes);
      setGrid(doc.grid);
      setVp(doc.viewport);
      void setViewport(doc.viewport, { duration: 0 });
    },
    [
      tool,
      onTextChange,
      onColorChange,
      setNodes,
      setEdges,
      setViewport,
    ],
  );

  const quantize = useCallback(
    (x: number, y: number): [number, number] => {
      if (!grid.snap) return [x, y];
      return [snap(x, grid.size), snap(y, grid.size)];
    },
    [grid],
  );

  const onStrokePointerDown = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (tool !== "pen" && tool !== "eraser") return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      const flow = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      const [x, y] = quantize(flow.x, flow.y);
      if (tool === "eraser") {
        setStrokes((prev) =>
          prev.filter((s) => !strokeHit(s, x, y, 12 + s.width)),
        );
        return;
      }
      const stroke: CanvasStroke = {
        id: newId("s"),
        color: "#1a1f2a",
        width: 2.5,
        points: [[x, y]],
      };
      drawingRef.current = stroke;
      setStrokes((prev) => [...prev, stroke]);
    },
    [tool, screenToFlowPosition, quantize],
  );

  const onStrokePointerMove = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (tool === "eraser" && e.buttons === 1) {
        const flow = screenToFlowPosition({ x: e.clientX, y: e.clientY });
        const [x, y] = quantize(flow.x, flow.y);
        setStrokes((prev) =>
          prev.filter((s) => !strokeHit(s, x, y, 12 + s.width)),
        );
        return;
      }
      const cur = drawingRef.current;
      if (!cur || tool !== "pen") return;
      const flow = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      const [x, y] = quantize(flow.x, flow.y);
      const last = cur.points[cur.points.length - 1];
      if (last && Math.hypot(x - last[0], y - last[1]) < 1.5) return;
      cur.points.push([x, y]);
      setStrokes((prev) =>
        prev.map((s) =>
          s.id === cur.id ? { ...s, points: [...cur.points] } : s,
        ),
      );
    },
    [tool, screenToFlowPosition, quantize],
  );

  const onStrokePointerUp = useCallback(() => {
    drawingRef.current = null;
  }, []);

  const strokePaths = useMemo(() => {
    return strokes.map((s) => {
      if (s.points.length === 0) return null;
      const d = s.points
        .map((p, i) => `${i === 0 ? "M" : "L"}${p[0]} ${p[1]}`)
        .join(" ");
      return (
        <path
          key={s.id}
          d={d}
          fill="none"
          stroke={s.color}
          strokeWidth={s.width}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    });
  }, [strokes]);

  const vp = getViewport();
  const transform = `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})`;

  const tools: { id: BoardTool; label: string; icon: typeof PenLine }[] = [
    { id: "select", label: t("canvas.toolSelect"), icon: MousePointer2 },
    { id: "pan", label: t("canvas.toolPan"), icon: Hand },
    { id: "pen", label: t("canvas.toolPen"), icon: PenLine },
    { id: "eraser", label: t("canvas.toolEraser"), icon: Eraser },
    { id: "sticky", label: t("canvas.toolSticky"), icon: StickyNote },
    { id: "connect", label: t("canvas.toolConnect"), icon: Plus },
  ];

  return (
    <div className="canvas-board">
      <div className="canvas-board-toolbar">
        <IconBtn
          icon={ArrowLeft} flipInRtl
          title={t("canvas.backToNote")}
          onClick={onClose}
        />
        <span className="insight-chart-title" style={{ margin: "0 0.35rem" }}>
          {t("canvas.title")}
        </span>
        {tools.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`btn ${tool === id ? "active" : ""}`}
            aria-pressed={tool === id}
            title={label}
            onClick={() => setTool(id)}
          >
            <Icon size={16} />
          </button>
        ))}
        <button
          type="button"
          className={`btn ${grid.visible ? "active" : ""}`}
          aria-pressed={grid.visible}
          title={t("canvas.toggleGrid")}
          onClick={() =>
            setGrid((g) => ({ ...g, visible: !g.visible }))
          }
        >
          <Grid3x3 size={16} />
        </button>
        <label className="sync-check" style={{ margin: 0, fontSize: "0.8rem" }}>
          <input
            type="checkbox"
            checked={grid.snap}
            onChange={(e) =>
              setGrid((g) => ({ ...g, snap: e.target.checked }))
            }
          />
          {t("canvas.snap")}
        </label>
        <ToolbarMenu
          label={t("canvas.templates")}
          items={[
            {
              id: "blank",
              label: t("canvas.templateBlank"),
              onSelect: () => applyTemplate(templateBlank()),
            },
            {
              id: "cluster",
              label: t("canvas.templateCluster"),
              onSelect: () => applyTemplate(templateStickyCluster()),
            },
            {
              id: "matrix",
              label: t("canvas.templateMatrix"),
              onSelect: () => applyTemplate(templateMatrix2x2()),
            },
          ]}
        />
      </div>
      <div className="canvas-board-stage">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onPaneClick={onPaneClick}
          onMoveEnd={onMoveEnd}
          nodeTypes={nodeTypes}
          nodesDraggable={tool === "select" || tool === "connect"}
          nodesConnectable={tool === "connect"}
          elementsSelectable={tool === "select" || tool === "connect"}
          panOnDrag={tool === "pan" || tool === "select"}
          selectionOnDrag={tool === "select"}
          snapToGrid={grid.snap}
          snapGrid={[grid.size, grid.size]}
          fitView={false}
          proOptions={{ hideAttribution: true }}
        >
          {grid.visible && (
            <Background
              variant={BackgroundVariant.Dots}
              gap={grid.size}
              size={1}
            />
          )}
          <Controls />
          <MiniMap pannable zoomable />
        </ReactFlow>
        <svg
          className={`canvas-stroke-layer${
            tool === "pen" || tool === "eraser" ? " interactive" : ""
          }${tool === "eraser" ? " eraser" : ""}`}
          onPointerDown={onStrokePointerDown}
          onPointerMove={onStrokePointerMove}
          onPointerUp={onStrokePointerUp}
          onPointerCancel={onStrokePointerUp}
        >
          <g style={{ transform, transformOrigin: "0 0" }}>{strokePaths}</g>
        </svg>
      </div>
    </div>
  );
}

export function CanvasBoard(props: Props) {
  return (
    <ReactFlowProvider>
      <CanvasBoardInner {...props} />
    </ReactFlowProvider>
  );
}
