import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  getAppConfig,
  setInsightMapPrefs,
} from "../app/config";
import type { GraphEdge, IndexedNote, TagStat } from "../meta/types";
import { openTasks } from "../tasks/filters";
import type { TaskItem } from "../tasks/types";
import {
  filterGraph,
  matchGraphNotes,
  normalizeInsightMapMode,
  type InsightMapMode,
} from "./graphFilter";
import {
  GRAPH_VIEW_IDENTITY,
  clientToSvg,
  framePoint,
  svgToGraph,
  zoomAt,
  type GraphView,
} from "./graphViewport";

type SimNode = {
  path: string;
  name: string;
  category: string | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
};

type Props = {
  notes: IndexedNote[];
  edges: GraphEdge[];
  tasks: TaskItem[];
  tags: TagStat[];
  folders: string[];
  activePath: string | null;
  onOpenNote: (path: string) => void;
};

const MAX_NODES = 200;
/** Above this, labels show on hover / active / find hit only (#95). */
const DENSE_LABEL_AT = 48;

const MODES: InsightMapMode[] = [
  "all",
  "tag",
  "folder",
  "openTasks",
  "wikiOnly",
];

function cssVar(name: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return v || fallback;
}

function graphPalette(): string[] {
  return [
    cssVar("--accent", "#2f5f8a"),
    cssVar("--ok", "#2a6b4e"),
    cssVar("--warn", "#9a6b20"),
    cssVar("--danger", "#a63d3d"),
    cssVar("--text-dim", "#4a453c"),
    cssVar("--muted", "#6e675c"),
    cssVar("--accent-border", "#3a6ea5"),
  ];
}

function colorForCategory(category: string | null): string {
  if (!category) return cssVar("--muted", "#6e675c");
  let hash = 0;
  for (let i = 0; i < category.length; i += 1) {
    hash = (hash * 31 + category.charCodeAt(i)) | 0;
  }
  const palette = graphPalette();
  return palette[Math.abs(hash) % palette.length];
}

function modeLabelKey(mode: InsightMapMode): string {
  switch (mode) {
    case "all":
      return "insight.mapModeAll";
    case "tag":
      return "insight.mapModeTag";
    case "folder":
      return "insight.mapModeFolder";
    case "openTasks":
      return "insight.mapModeOpenTasks";
    case "wikiOnly":
      return "insight.mapModeWikiOnly";
  }
}

export function NoteGraph({
  notes,
  edges,
  tasks,
  tags,
  folders,
  activePath,
  onOpenNote,
}: Props) {
  const { t } = useTranslation();
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 640, h: 360 });
  const [mode, setMode] = useState<InsightMapMode>("all");
  const [tagKey, setTagKey] = useState<string | null>(null);
  const [folderPrefix, setFolderPrefix] = useState<string | null>(null);
  const [prefsReady, setPrefsReady] = useState(false);
  const [view, setView] = useState<GraphView>(GRAPH_VIEW_IDENTITY);
  const [findQuery, setFindQuery] = useState("");
  const [findIndex, setFindIndex] = useState(0);
  const [findHit, setFindHit] = useState<string | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;

  useEffect(() => {
    let cancelled = false;
    void getAppConfig()
      .then((c) => {
        if (cancelled) return;
        setMode(normalizeInsightMapMode(c.insightMapMode));
        setTagKey(c.insightMapTag?.trim() ? c.insightMapTag.trim() : null);
        setFolderPrefix(
          c.insightMapFolder?.trim() ? c.insightMapFolder.trim() : null,
        );
        setPrefsReady(true);
      })
      .catch(() => {
        if (!cancelled) setPrefsReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const persistPrefs = (
    nextMode: InsightMapMode,
    nextTag: string | null,
    nextFolder: string | null,
  ) => {
    void setInsightMapPrefs({
      mode: nextMode,
      tag: nextTag,
      folder: nextFolder,
    }).catch(() => {
      /* ignore */
    });
  };

  const openTaskPaths = useMemo(() => {
    const set = new Set<string>();
    for (const task of openTasks(tasks)) {
      if (task.notePath) set.add(task.notePath);
    }
    return set;
  }, [tasks]);

  const filtered = useMemo(
    () =>
      filterGraph({
        notes,
        edges,
        mode,
        tagKey,
        folderPrefix,
        openTaskPaths,
        maxNodes: MAX_NODES,
      }),
    [notes, edges, mode, tagKey, folderPrefix, openTaskPaths],
  );

  const visibleNotes = filtered.notes;
  const truncated = filtered.truncated;
  const visibleEdges = filtered.edges;
  const denseLabels = visibleNotes.length >= DENSE_LABEL_AT;

  const findHits = useMemo(
    () => matchGraphNotes(visibleNotes, findQuery),
    [visibleNotes, findQuery],
  );

  const nodesRef = useRef<SimNode[]>([]);
  const posCacheRef = useRef(new Map<string, { x: number; y: number }>());
  const [, bump] = useState(0);
  const dragRef = useRef<{ path: string; dx: number; dy: number } | null>(
    null,
  );
  const panRef = useRef<{
    startX: number;
    startY: number;
    origin: GraphView;
  } | null>(null);
  const movedRef = useRef(false);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const rect = el.getBoundingClientRect();
      setSize({ w: Math.max(320, rect.width), h: Math.max(240, rect.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const cx = size.w / 2;
    const cy = size.h / 2;
    const cache = posCacheRef.current;
    for (const n of nodesRef.current) {
      cache.set(n.path, { x: n.x, y: n.y });
    }
    nodesRef.current = visibleNotes.map((n, i) => {
      const prev = cache.get(n.path);
      if (prev) {
        return {
          path: n.path,
          name: n.name,
          category: n.category,
          x: prev.x,
          y: prev.y,
          vx: 0,
          vy: 0,
        };
      }
      const angle = (i / Math.max(1, visibleNotes.length)) * Math.PI * 2;
      const r = 40 + (i % 7) * 18;
      return {
        path: n.path,
        name: n.name,
        category: n.category,
        x: cx + Math.cos(angle) * r,
        y: cy + Math.sin(angle) * r,
        vx: 0,
        vy: 0,
      };
    });
    const keep = new Set(visibleNotes.map((n) => n.path));
    for (const path of [...cache.keys()]) {
      if (!keep.has(path)) cache.delete(path);
    }
    bump((n) => n + 1);
  }, [visibleNotes, size.w, size.h]);

  useEffect(() => {
    let raf = 0;
    let running = true;

    const tick = () => {
      if (!running) return;
      const nodes = nodesRef.current;
      const byPath = new Map(nodes.map((n) => [n.path, n]));
      const cx = size.w / 2;
      const cy = size.h / 2;

      for (let i = 0; i < nodes.length; i += 1) {
        for (let j = i + 1; j < nodes.length; j += 1) {
          const a = nodes[i];
          const b = nodes[j];
          let dx = a.x - b.x;
          let dy = a.y - b.y;
          const dist = Math.hypot(dx, dy) || 0.01;
          const force = 800 / (dist * dist);
          dx = (dx / dist) * force;
          dy = (dy / dist) * force;
          a.vx += dx;
          a.vy += dy;
          b.vx -= dx;
          b.vy -= dy;
        }
      }

      for (const edge of visibleEdges) {
        const a = byPath.get(edge.from);
        const b = byPath.get(edge.to);
        if (!a || !b) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.01;
        const target = edge.kind === "wiki" ? 90 : 120;
        const force = (dist - target) * 0.02;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        a.vx += fx;
        a.vy += fy;
        b.vx -= fx;
        b.vy -= fy;
      }

      for (const n of nodes) {
        if (dragRef.current?.path === n.path) continue;
        n.vx += (cx - n.x) * 0.004;
        n.vy += (cy - n.y) * 0.004;
        n.vx *= 0.85;
        n.vy *= 0.85;
        n.x += n.vx;
        n.y += n.vy;
        n.x = Math.min(size.w - 24, Math.max(24, n.x));
        n.y = Math.min(size.h - 24, Math.max(24, n.y));
      }

      bump((v) => v + 1);
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => {
      running = false;
      cancelAnimationFrame(raf);
    };
  }, [visibleEdges, size.w, size.h]);

  const framePath = (path: string | null) => {
    if (!path) return;
    const node = nodesRef.current.find((n) => n.path === path);
    if (!node) return;
    setView((v) => framePoint(v, node.x, node.y, size));
  };

  // Frame the open note when it changes and is on the map (#95).
  useEffect(() => {
    if (!activePath) return;
    if (!visibleNotes.some((n) => n.path === activePath)) return;
    // Defer one frame so sim positions exist after a mode change.
    const id = requestAnimationFrame(() => framePath(activePath));
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only re-frame on path/filter change
  }, [activePath, visibleNotes]);

  const jumpFind = (index: number) => {
    if (findHits.length === 0) {
      setFindHit(null);
      return;
    }
    const i = ((index % findHits.length) + findHits.length) % findHits.length;
    setFindIndex(i);
    const hit = findHits[i]!;
    setFindHit(hit.path);
    framePath(hit.path);
  };

  const pointerToGraph = (clientX: number, clientY: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const svg = clientToSvg(clientX, clientY, rect, size);
    return svgToGraph(svg.x, svg.y, viewRef.current);
  };

  const nodes = nodesRef.current;
  const byPath = new Map(nodes.map((n) => [n.path, n]));

  return (
    <div className="insight-graph">
      <div className="insight-chart-title">
        {t("insight.graphTitle")}
        {truncated && (
          <span className="muted" style={{ marginInlineStart: "0.5rem" }}>
            {t("insight.graphTruncated", { count: MAX_NODES })}
          </span>
        )}
      </div>
      <div
        className="segmented insight-map-modes"
        role="group"
        aria-label={t("insight.mapModes")}
      >
        {MODES.map((m) => (
          <button
            key={m}
            type="button"
            className={mode === m ? "active" : ""}
            aria-pressed={mode === m}
            disabled={!prefsReady}
            onClick={() => {
              setMode(m);
              persistPrefs(m, tagKey, folderPrefix);
            }}
          >
            {t(modeLabelKey(m))}
          </button>
        ))}
      </div>
      {mode === "tag" && (
        <div className="filter-chips insight-map-chips">
          {tags.length === 0 ? (
            <span className="muted">{t("insight.mapNoTags")}</span>
          ) : (
            tags.map((tag) => (
              <button
                key={tag.key}
                type="button"
                className={`pill${tagKey === tag.key ? " active" : ""}`}
                onClick={() => {
                  const next = tagKey === tag.key ? null : tag.key;
                  setTagKey(next);
                  persistPrefs(mode, next, folderPrefix);
                }}
              >
                #{tag.label}
              </button>
            ))
          )}
        </div>
      )}
      {mode === "folder" && (
        <label className="insight-map-folder">
          <span className="muted">{t("insight.mapFolder")}</span>
          <select
            className="field"
            value={folderPrefix ?? ""}
            onChange={(e) => {
              const next = e.target.value.trim() || null;
              setFolderPrefix(next);
              persistPrefs(mode, tagKey, next);
            }}
          >
            <option value="">{t("insight.mapFolderPick")}</option>
            {folders.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="insight-graph-toolbar">
        <label className="insight-graph-find">
          <span className="visually-hidden">{t("insight.graphFind")}</span>
          <input
            className="field"
            value={findQuery}
            placeholder={t("insight.graphFindPlaceholder")}
            onChange={(e) => {
              setFindQuery(e.target.value);
              setFindIndex(0);
              setFindHit(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (!findHits.length) return;
                const next = findHit
                  ? findIndex + (e.shiftKey ? -1 : 1)
                  : 0;
                jumpFind(next);
              }
            }}
          />
        </label>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={findHits.length === 0}
          onClick={() => jumpFind(findIndex + 1)}
        >
          {findHits.length
            ? t("insight.graphFindNext", {
                current: findIndex + 1,
                total: findHits.length,
              })
            : t("insight.graphFind")}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          title={t("insight.graphResetView")}
          onClick={() => setView(GRAPH_VIEW_IDENTITY)}
        >
          {t("insight.graphResetView")}
        </button>
      </div>
      {visibleEdges.length === 0 && (
        <p className="muted insight-graph-empty">{t("insight.graphNoEdges")}</p>
      )}
      <svg
        ref={svgRef}
        className={`insight-graph-svg${denseLabels ? " dense-labels" : ""}`}
        viewBox={`0 0 ${size.w} ${size.h}`}
        onWheel={(e) => {
          e.preventDefault();
          const rect = svgRef.current?.getBoundingClientRect();
          if (!rect) return;
          const svg = clientToSvg(e.clientX, e.clientY, rect, size);
          const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
          setView((v) => zoomAt(v, factor, svg.x, svg.y));
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          // Background pan — node handlers stopPropagation.
          (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
          panRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            origin: viewRef.current,
          };
        }}
        onPointerMove={(e) => {
          const pan = panRef.current;
          if (!pan) return;
          const rect = svgRef.current?.getBoundingClientRect();
          if (!rect) return;
          const dx =
            ((e.clientX - pan.startX) / Math.max(rect.width, 1)) * size.w;
          const dy =
            ((e.clientY - pan.startY) / Math.max(rect.height, 1)) * size.h;
          setView({
            scale: pan.origin.scale,
            tx: pan.origin.tx + dx,
            ty: pan.origin.ty + dy,
          });
        }}
        onPointerUp={() => {
          panRef.current = null;
        }}
        onPointerCancel={() => {
          panRef.current = null;
        }}
      >
        <g
          transform={`translate(${view.tx} ${view.ty}) scale(${view.scale})`}
        >
          {visibleEdges.map((e) => {
            const a = byPath.get(e.from);
            const b = byPath.get(e.to);
            if (!a || !b) return null;
            return (
              <line
                key={`${e.kind}:${e.from}:${e.to}`}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                className={`graph-edge graph-edge-${e.kind}`}
              />
            );
          })}
          {nodes.map((n) => {
            const isActive = n.path === activePath;
            const isFind = n.path === findHit;
            return (
              <g
                key={n.path}
                transform={`translate(${n.x}, ${n.y})`}
                className={`graph-node${isActive ? " active" : ""}${isFind ? " find-hit" : ""}`}
                onPointerDown={(ev) => {
                  ev.stopPropagation();
                  ev.currentTarget.setPointerCapture(ev.pointerId);
                  movedRef.current = false;
                  const g = pointerToGraph(ev.clientX, ev.clientY);
                  dragRef.current = {
                    path: n.path,
                    dx: g.x - n.x,
                    dy: g.y - n.y,
                  };
                }}
                onPointerMove={(ev) => {
                  const drag = dragRef.current;
                  if (!drag || drag.path !== n.path) return;
                  movedRef.current = true;
                  const g = pointerToGraph(ev.clientX, ev.clientY);
                  n.x = g.x - drag.dx;
                  n.y = g.y - drag.dy;
                  n.vx = 0;
                  n.vy = 0;
                }}
                onPointerUp={() => {
                  const wasDrag = movedRef.current;
                  dragRef.current = null;
                  if (!wasDrag) onOpenNote(n.path);
                }}
              >
                {isActive && (
                  <circle
                    r={14}
                    className="graph-node-pulse"
                    fill="none"
                  />
                )}
                <circle r={8} fill={colorForCategory(n.category)} />
                <title>{n.name}</title>
                <text y={20} textAnchor="middle" className="graph-label">
                  {n.name.length > 18 ? `${n.name.slice(0, 16)}…` : n.name}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}
