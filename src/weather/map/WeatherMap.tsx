/**
 * Weather map (#157, ADR-0009): Natural Earth outlines drawn on a canvas,
 * one overlay at a time (radar / satellite tiles or a forecast field), and
 * a timeline running from observed frames into the forecast.
 *
 * Off until the user turns it on; while off nothing here talks to Rust.
 */
import { LocateFixed, Minus, Pause, Play, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { IconBtn } from "../../ui/IconBtn";
import {
  setWeatherMapEnabled,
  weatherMapGrid,
  weatherMapIndex,
  type WeatherMapGrid,
  type WeatherSavedPlace,
} from "../api";
import { colorFor, formatValue, legend, legendUnit, sampleGrid, toCelsius } from "./field";
import {
  MAX_ZOOM,
  MIN_ZOOM,
  clampView,
  lonToUnit,
  latToUnit,
  panBy,
  project,
  unproject,
  visibleTiles,
  worldSize,
  type View,
} from "./projection";
import { clearTiles, getTile, onTileLoaded } from "./tiles";
import {
  MAP_LAYERS,
  buildTimeline,
  nowIndex,
  relativeLabel,
  satelliteFor,
  satelliteTimes,
  type Frame,
  type MapLayer,
} from "./timeline";
import { decodeArcs, ringsOf, type Topology } from "./topo";
import "./weatherMap.css";

type Props = {
  place: WeatherSavedPlace;
  /** Other saved places, shown as small markers. */
  others: WeatherSavedPlace[];
  units: string;
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  onError?: (message: string) => void;
};

type Atlas = { land: Path2D; borders: Path2D };

const HOSTS = "api.rainviewer.com, tilecache.rainviewer.com, gibs.earthdata.nasa.gov, api.open-meteo.com";
const START_ZOOM = 6;
const PLAY_MS = 700;
const FIELD_SCALE = 4;
const RADAR_MAX_ZOOM = 7;
const SATELLITE_MAX_ZOOM = 6;
/** RainViewer "universal blue" palette, light to heavy (rain; snow is drawn in tan). */
const RADAR_LEGEND = [
  { color: "#9bd3ea", label: "" },
  { color: "#2f8fd8", label: "" },
  { color: "#1b4fb0", label: "" },
  { color: "#f3c13a", label: "" },
  { color: "#e0452f", label: "" },
];

let atlasPromise: Promise<Atlas> | null = null;
/** Country outlines (bundled, lazy): built once as unit-square paths. */
function loadAtlas(): Promise<Atlas> {
  atlasPromise ??= import("world-atlas/countries-50m.json").then((mod) => {
    const topology = (mod.default ?? mod) as unknown as Topology;
    const arcs = decodeArcs(topology);
    const borders = new Path2D();
    for (const arc of arcs) {
      borders.moveTo(arc[0]!, arc[1]!);
      for (let i = 2; i < arc.length; i += 2) borders.lineTo(arc[i]!, arc[i + 1]!);
    }
    const land = new Path2D();
    for (const ring of ringsOf(topology, "land", arcs)) {
      land.moveTo(ring[0]!, ring[1]!);
      for (let i = 2; i < ring.length; i += 2) land.lineTo(ring[i]!, ring[i + 1]!);
      land.closePath();
    }
    return { land, borders };
  });
  return atlasPromise;
}

function gridValues(grid: WeatherMapGrid, layer: MapLayer, index: number): readonly (number | null)[] | null {
  const field =
    layer === "precipitation"
      ? grid.precipitation
      : layer === "clouds"
        ? grid.cloudCover
        : layer === "temperature"
          ? grid.temperature
          : grid.windSpeed;
  return field[index] ?? null;
}

/** Fractional row / column of a coordinate in the grid (handles the date line). */
function gridCell(grid: WeatherMapGrid, lon: number, lat: number): { row: number; col: number } {
  const row = (lat - grid.lats[0]!) / (grid.lats[1]! - grid.lats[0]!);
  const dLon = ((lon - grid.lons[0]! + 540) % 360) - 180;
  const col = dLon / (((grid.lons[1]! - grid.lons[0]! + 540) % 360) - 180);
  return { row, col };
}

export function WeatherMap({ place, others, units, enabled, onEnabledChange, onError }: Props) {
  const { t, i18n } = useTranslation();
  const [layer, setLayer] = useState<MapLayer>("precipitation");
  const [radarTimes, setRadarTimes] = useState<number[]>([]);
  const [radarError, setRadarError] = useState(false);
  const [grid, setGrid] = useState<WeatherMapGrid | null>(null);
  const [gridError, setGridError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const [frameIdx, setFrameIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [view, setView] = useState<View>(() =>
    clampView({ lon: place.longitude, lat: place.latitude, zoom: START_ZOOM }),
  );
  const [size, setSize] = useState({ w: 640, h: 380 });
  const [atlas, setAtlas] = useState<Atlas | null>(null);
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fieldRef = useRef<HTMLCanvasElement | null>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);

  const satellite = useMemo(() => satelliteFor(place.longitude), [place.longitude]);

  // Recentre when the place changes.
  useEffect(() => {
    setView(clampView({ lon: place.longitude, lat: place.latitude, zoom: START_ZOOM }));
  }, [place.latitude, place.longitude]);

  // Map data: radar frame list and the forecast grid around the place.
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    setLoading(true);
    setNowSec(Math.floor(Date.now() / 1000));
    const index = weatherMapIndex()
      .then((idx) => {
        if (!alive) return;
        setRadarTimes(idx.radarTimes);
        setRadarError(idx.radarError != null || idx.radarTimes.length === 0);
      })
      .catch(() => {
        if (!alive) return;
        setRadarTimes([]);
        setRadarError(true);
      });
    const field = weatherMapGrid(place.latitude, place.longitude)
      .then((g) => {
        if (!alive) return;
        setGrid(g);
        setGridError(false);
      })
      .catch(() => {
        if (!alive) return;
        setGrid(null);
        setGridError(true);
      });
    void Promise.all([index, field]).finally(() => {
      if (alive) setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [enabled, place.latitude, place.longitude]);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void loadAtlas().then((a) => {
      if (alive) setAtlas(a);
    });
    const off = onTileLoaded(() => setTick((n) => n + 1));
    return () => {
      alive = false;
      off();
    };
  }, [enabled]);

  const frames = useMemo<Frame[]>(
    () =>
      buildTimeline(layer, {
        radarTimes,
        satelliteTimes: satellite ? satelliteTimes(nowSec) : [],
        gridTimes: grid?.times ?? [],
        now: nowSec,
      }),
    [grid, layer, nowSec, radarTimes, satellite],
  );
  const nowAt = useMemo(() => nowIndex(frames, nowSec), [frames, nowSec]);

  // A new timeline (layer, place or data changed) starts on "now".
  useEffect(() => {
    setFrameIdx(nowAt);
  }, [nowAt, frames.length, layer]);

  const frame: Frame | null = frames[Math.min(frameIdx, frames.length - 1)] ?? null;

  useEffect(() => {
    if (!playing || frames.length < 2) return;
    const id = window.setInterval(() => setFrameIdx((i) => (i + 1) % frames.length), PLAY_MS);
    return () => window.clearInterval(id);
  }, [playing, frames.length]);

  // Stop playing when the window is hidden.
  useEffect(() => {
    const stop = () => {
      if (document.hidden) setPlaying(false);
    };
    document.addEventListener("visibilitychange", stop);
    return () => document.removeEventListener("visibilitychange", stop);
  }, []);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || !enabled) return;
    const fit = () => {
      const w = Math.max(240, Math.round(wrap.clientWidth));
      setSize({ w, h: Math.round(Math.max(260, Math.min(520, w * 0.58))) });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [enabled]);

  // ---- drawing
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !enabled) return;
    const { w, h } = size;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const cs = getComputedStyle(canvas);
    const v = (name: string, fb: string) => cs.getPropertyValue(name).trim() || fb;
    const sea = v("--bg", "#0c0e12");
    const landColor = v("--panel-solid", "#1a1d24");
    const text = v("--text", "#eee");
    const accent = v("--accent", "#8eb4d8");

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, w, h);

    const world = worldSize(view.zoom);
    const left = lonToUnit(view.lon) * world - w / 2;
    const top = latToUnit(view.lat) * world - h / 2;
    /** Run `paint` in unit-square coordinates for every visible copy of the world. */
    const eachWorld = (paint: () => void) => {
      for (let copy = Math.floor(left / world); copy * world - left < w; copy += 1) {
        ctx.save();
        ctx.translate(copy * world - left, -top);
        ctx.scale(world, world);
        paint();
        ctx.restore();
      }
    };

    if (atlas) {
      ctx.fillStyle = landColor;
      eachWorld(() => ctx.fill(atlas.land));
    }

    // Overlay for the frame on screen.
    if (frame) {
      if (frame.source === "radar" || frame.source === "satellite") {
        const id = frame.source === "radar" ? "radar" : satellite;
        const maxZoom = frame.source === "radar" ? RADAR_MAX_ZOOM : SATELLITE_MAX_ZOOM;
        if (id) {
          ctx.globalAlpha = frame.source === "radar" ? 0.85 : 0.8;
          ctx.imageSmoothingEnabled = true;
          for (const tile of visibleTiles(view, w, h, maxZoom)) {
            const bmp = getTile(id, frame.time, tile.z, tile.x, tile.y);
            // Whole pixels, so neighbouring tiles meet without seams.
            if (bmp) ctx.drawImage(bmp, Math.round(tile.sx), Math.round(tile.sy), tile.size, tile.size);
          }
          ctx.globalAlpha = 1;
          // While playing, warm up the next frame of the same kind.
          const next = frames[frameIdx + 1];
          if (playing && next && next.source === frame.source) {
            for (const tile of visibleTiles(view, w, h, maxZoom)) getTile(id, next.time, tile.z, tile.x, tile.y);
          }
        }
      } else if (grid) {
        const values = gridValues(grid, layer, frame.gridIndex);
        if (values) {
          const fw = Math.ceil(w / FIELD_SCALE);
          const fh = Math.ceil(h / FIELD_SCALE);
          const off = (fieldRef.current ??= document.createElement("canvas"));
          if (off.width !== fw || off.height !== fh) {
            off.width = fw;
            off.height = fh;
          }
          const fctx = off.getContext("2d");
          if (fctx) {
            const img = fctx.createImageData(fw, fh);
            const rows = grid.lats.length;
            const cols = grid.lons.length;
            for (let py = 0; py < fh; py += 1) {
              for (let px = 0; px < fw; px += 1) {
                const at = unproject(view, w, h, (px + 0.5) * FIELD_SCALE, (py + 0.5) * FIELD_SCALE);
                const cell = gridCell(grid, at.lon, at.lat);
                const raw = sampleGrid(values, rows, cols, cell.row, cell.col);
                if (raw == null) continue;
                const c = colorFor(layer, layer === "temperature" ? toCelsius(raw, grid.units) : raw);
                // Fade out towards the edge of the covered box.
                const edge = Math.min(cell.row, rows - 1 - cell.row, cell.col, cols - 1 - cell.col);
                const o = (py * fw + px) * 4;
                img.data[o] = c[0];
                img.data[o + 1] = c[1];
                img.data[o + 2] = c[2];
                img.data[o + 3] = Math.round(c[3] * 255 * Math.min(1, edge / 0.6));
              }
            }
            fctx.putImageData(img, 0, 0);
            ctx.imageSmoothingEnabled = true;
            ctx.drawImage(off, 0, 0, fw * FIELD_SCALE, fh * FIELD_SCALE);
          }
          if (layer === "wind") {
            // Arrows point where the wind is going; longer means stronger.
            const dirs = grid.windDirection[frame.gridIndex];
            ctx.strokeStyle = text;
            ctx.fillStyle = text;
            ctx.lineWidth = 1.5;
            grid.lats.forEach((lat, r) => {
              grid.lons.forEach((lon, c) => {
                const speed = values[r * grid.lons.length + c];
                const from = dirs?.[r * grid.lons.length + c];
                if (speed == null || from == null || speed < 2) return;
                const p = project(view, w, h, lon, lat);
                if (p.x < -20 || p.y < -20 || p.x > w + 20 || p.y > h + 20) return;
                const a = ((from + 180) * Math.PI) / 180;
                const len = Math.min(22, 6 + speed * 0.3);
                const dx = Math.sin(a) * len;
                const dy = -Math.cos(a) * len;
                ctx.beginPath();
                ctx.moveTo(p.x - dx / 2, p.y - dy / 2);
                ctx.lineTo(p.x + dx / 2, p.y + dy / 2);
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(p.x + dx / 2, p.y + dy / 2);
                ctx.lineTo(p.x + dx / 2 - Math.sin(a - 0.5) * 5, p.y + dy / 2 + Math.cos(a - 0.5) * 5);
                ctx.lineTo(p.x + dx / 2 - Math.sin(a + 0.5) * 5, p.y + dy / 2 + Math.cos(a + 0.5) * 5);
                ctx.closePath();
                ctx.fill();
              });
            });
          }
        }
      }
    }

    if (atlas) {
      // Coasts and borders go over the overlay so they stay readable.
      ctx.strokeStyle = text;
      ctx.globalAlpha = 0.45;
      eachWorld(() => {
        ctx.lineWidth = 1 / world;
        ctx.stroke(atlas.borders);
      });
      ctx.globalAlpha = 1;
    }

    // Places: the selected one filled, the others as rings.
    ctx.font = "12px sans-serif";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    const label = (p: { x: number; y: number }, name: string) => {
      const short = name.split(",")[0] ?? name;
      ctx.lineWidth = 3;
      ctx.strokeStyle = sea;
      ctx.strokeText(short, p.x + 9, p.y);
      ctx.fillStyle = text;
      ctx.fillText(short, p.x + 9, p.y);
    };
    for (const other of others) {
      const p = project(view, w, h, other.longitude, other.latitude);
      if (p.x < 0 || p.y < 0 || p.x > w || p.y > h) continue;
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = text;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.stroke();
      label(p, other.label);
    }
    const here = project(view, w, h, place.longitude, place.latitude);
    ctx.fillStyle = accent;
    ctx.strokeStyle = sea;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(here.x, here.y, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    label(here, place.label);
  }, [atlas, enabled, frame, frameIdx, frames, grid, layer, others, place, playing, satellite, size, tick, view]);

  const zoomBy = useCallback((delta: number) => {
    setView((cur) => clampView({ ...cur, zoom: cur.zoom + delta }));
  }, []);
  const recentre = useCallback(() => {
    setView((cur) => clampView({ lon: place.longitude, lat: place.latitude, zoom: cur.zoom }));
  }, [place.latitude, place.longitude]);

  const toggle = async (next: boolean) => {
    setBusy(true);
    try {
      await setWeatherMapEnabled(next);
      if (!next) {
        clearTiles();
        setPlaying(false);
        setGrid(null);
        setRadarTimes([]);
      }
      onEnabledChange(next);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const timeFormat = useMemo(
    () => new Intl.DateTimeFormat(i18n.language, { weekday: "short", hour: "2-digit", minute: "2-digit" }),
    [i18n.language],
  );

  if (!enabled) {
    return (
      <section className="sync-card weather-section wmap" aria-labelledby="weather-map-title">
        <div className="insight-chart-title" id="weather-map-title">
          {t("weather.map.title")}
        </div>
        <p className="sync-help muted">{t("weather.map.optIn")}</p>
        <p className="sync-help muted">{t("weather.map.hosts", { hosts: HOSTS })}</p>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void toggle(true)}>
          {t("weather.map.turnOn")}
        </button>
      </section>
    );
  }

  const frameTime = frame ? timeFormat.format(new Date(frame.time * 1000)) : "";
  const rel = frame ? relativeLabel(frame.time, nowSec) : "";
  const sourceLabel = frame
    ? frame.source === "radar"
      ? t("weather.map.sourceRadar")
      : frame.source === "satellite"
        ? t("weather.map.sourceSatellite")
        : t("weather.map.sourceModel")
    : "";
  let atPlace = "";
  if (frame && frame.source === "grid" && grid) {
    const values = gridValues(grid, layer, frame.gridIndex);
    const cell = gridCell(grid, place.longitude, place.latitude);
    const value = values ? sampleGrid(values, grid.lats.length, grid.lons.length, cell.row, cell.col) : null;
    if (value != null) {
      atPlace = t("weather.map.atPlace", {
        place: place.label.split(",")[0],
        value: formatValue(layer, value, grid.units),
      });
    }
  }
  const notes: string[] = [];
  if (gridError) notes.push(t("weather.map.error"));
  if (grid?.stale) {
    notes.push(t("weather.map.stale", { time: timeFormat.format(new Date(grid.fetchedAtMs)) }));
  }
  if (layer === "precipitation" && radarError && !loading) notes.push(t("weather.map.radarUnavailable"));
  if (layer === "clouds" && !satellite) notes.push(t("weather.map.noSatellite"));
  // Radar tiles arrive already coloured by RainViewer, so their legend is
  // that palette from light to heavy rather than our own scale.
  const onRadar = frame?.source === "radar";
  const onSatellite = frame?.source === "satellite";
  const swatches = onRadar ? RADAR_LEGEND : onSatellite ? [] : legend(layer, units);
  const max = Math.max(0, frames.length - 1);
  const layerName = t(`weather.map.layers.${layer}`);

  return (
    <section className="sync-card weather-section wmap" aria-labelledby="weather-map-title">
      <div className="wmap-head">
        <div className="insight-chart-title" id="weather-map-title">
          {t("weather.map.title")}
        </div>
        <div className="mode-segmented wmap-layers" role="group" aria-label={t("weather.map.layer")}>
          {MAP_LAYERS.map((id) => (
            <button
              key={id}
              type="button"
              className={layer === id ? "active" : ""}
              aria-pressed={layer === id}
              onClick={() => setLayer(id)}
            >
              {t(`weather.map.layers.${id}`)}
            </button>
          ))}
        </div>
      </div>

      <div className="wmap-stage" ref={wrapRef}>
        <canvas
          ref={canvasRef}
          className="wmap-canvas"
          style={{ height: size.h }}
          tabIndex={0}
          role="img"
          aria-label={t("weather.map.canvasLabel", {
            layer: layerName,
            time: [frameTime, sourceLabel, atPlace].filter(Boolean).join(", "),
          })}
          onPointerDown={(e) => {
            drag.current = { x: e.clientX, y: e.clientY };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const from = drag.current;
            if (!from) return;
            const dx = e.clientX - from.x;
            const dy = e.clientY - from.y;
            drag.current = { x: e.clientX, y: e.clientY };
            setView((cur) => panBy(cur, dx, dy));
          }}
          onPointerUp={() => {
            drag.current = null;
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
          onDoubleClick={() => zoomBy(1)}
          onWheel={(e) => {
            // Plain scrolling stays with the page; pinch / ⌘-scroll zooms.
            if (!e.ctrlKey && !e.metaKey) return;
            zoomBy(e.deltaY < 0 ? 1 : -1);
          }}
          onKeyDown={(e) => {
            const step = 60;
            if (e.key === "ArrowLeft") setView((cur) => panBy(cur, step, 0));
            else if (e.key === "ArrowRight") setView((cur) => panBy(cur, -step, 0));
            else if (e.key === "ArrowUp") setView((cur) => panBy(cur, 0, step));
            else if (e.key === "ArrowDown") setView((cur) => panBy(cur, 0, -step));
            else if (e.key === "+" || e.key === "=") zoomBy(1);
            else if (e.key === "-") zoomBy(-1);
            else return;
            e.preventDefault();
          }}
        />
        <div className="wmap-zoom">
          <IconBtn icon={Plus} title={t("weather.map.zoomIn")} disabled={view.zoom >= MAX_ZOOM} onClick={() => zoomBy(1)} />
          <IconBtn icon={Minus} title={t("weather.map.zoomOut")} disabled={view.zoom <= MIN_ZOOM} onClick={() => zoomBy(-1)} />
          <IconBtn
            icon={LocateFixed}
            title={t("weather.map.recentre", { place: place.label.split(",")[0] })}
            onClick={recentre}
          />
        </div>
        <div className="wmap-legend" aria-label={t("weather.map.legend")}>
          {onRadar ? (
            <>
              <span className="wmap-legend-unit">{t("weather.map.legendLight")}</span>
              {swatches.map((s) => (
                <span key={s.color} className="wmap-swatch" style={{ background: s.color }} aria-hidden />
              ))}
              <span className="wmap-legend-unit">{t("weather.map.legendHeavy")}</span>
            </>
          ) : onSatellite ? (
            <span className="wmap-legend-unit">{t("weather.map.legendSatellite")}</span>
          ) : (
            <>
              <span className="wmap-legend-unit">{legendUnit(layer, units)}</span>
              {swatches.map((s) => (
                <span key={s.label} className="wmap-legend-item">
                  <span className="wmap-swatch" style={{ background: s.color }} aria-hidden />
                  {s.label}
                </span>
              ))}
            </>
          )}
        </div>
      </div>

      {/* Time always runs left to right, whatever the UI direction. */}
      <div className="wmap-timeline" dir="ltr">
        <IconBtn
          icon={playing ? Pause : Play}
          title={playing ? t("weather.map.pause") : t("weather.map.play")}
          disabled={frames.length < 2}
          onClick={() => setPlaying((p) => !p)}
        />
        <div className="wmap-slider">
          <input
            type="range"
            min={0}
            max={max}
            step={1}
            value={Math.min(frameIdx, max)}
            disabled={frames.length < 2}
            aria-label={t("weather.map.timeline")}
            aria-valuetext={[frameTime, rel, sourceLabel].filter(Boolean).join(", ")}
            onChange={(e) => {
              setPlaying(false);
              setFrameIdx(Number(e.target.value));
            }}
          />
          {frames.length > 1 ? (
            <span className="wmap-now" style={{ left: `${(nowAt / max) * 100}%` }} aria-hidden>
              {t("weather.map.now")}
            </span>
          ) : null}
        </div>
        <button
          type="button"
          className="btn btn-ghost wmap-now-btn"
          disabled={frames.length < 2 || frameIdx === nowAt}
          onClick={() => {
            setPlaying(false);
            setFrameIdx(nowAt);
          }}
        >
          {t("weather.map.now")}
        </button>
      </div>

      <p className="wmap-frame" role="status" aria-live={playing ? "off" : "polite"}>
        {loading && frames.length === 0 ? (
          t("common.loading")
        ) : frame ? (
          <>
            <strong>{frameTime}</strong>
            {rel ? <span className="mono"> {rel}</span> : null} · {sourceLabel}
            {atPlace ? ` · ${atPlace}` : ""}
          </>
        ) : (
          t("weather.map.noFrames")
        )}
      </p>
      {notes.map((n) => (
        <p key={n} className="sync-help muted wmap-note">
          {n}
        </p>
      ))}
      <p className="sync-help muted wmap-note">
        {t("weather.map.coverage", { place: place.label.split(",")[0] })} {t("weather.map.attribution")}
      </p>
      <details className="wmap-about">
        <summary>{t("weather.map.about")}</summary>
        <p className="sync-help muted">{t("weather.map.hosts", { hosts: HOSTS })}</p>
        <button type="button" className="btn" disabled={busy} onClick={() => void toggle(false)}>
          {t("weather.map.turnOff")}
        </button>
      </details>
    </section>
  );
}
