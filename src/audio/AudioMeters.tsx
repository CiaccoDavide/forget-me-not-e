import { t } from "../i18n";
import { useEffect, useRef } from "react";
import type { CaptureGraph, LevelSnapshot } from "./captureGraph";

type Props = {
  graphRef: React.MutableRefObject<CaptureGraph | null>;
  level: LevelSnapshot;
  active: boolean;
  /** Smaller wave/spec for dictation / command HUD. */
  compact?: boolean;
};

function cssColor(el: Element, name: string, fallback: string): string {
  const v = getComputedStyle(el).getPropertyValue(name).trim();
  return v || fallback;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function mixAccent(
  accent: string,
  danger: string,
  t: number,
  alpha: number,
): string {
  const a = hexToRgb(accent) ?? { r: 142, g: 180, b: 216 };
  const d = hexToRgb(danger) ?? { r: 201, g: 122, b: 122 };
  const r = Math.round(a.r + (d.r - a.r) * t);
  const g = Math.round(a.g + (d.g - a.g) * t);
  const b = Math.round(a.b + (d.b - a.b) * t);
  return `rgba(${r},${g},${b},${alpha})`;
}

export function AudioMeters({ graphRef, level, active, compact }: Props) {
  const waveRef = useRef<HTMLCanvasElement>(null);
  const specRef = useRef<HTMLCanvasElement>(null);
  const bandRef = useRef<HTMLDivElement>(null);
  const specCol = useRef(0);
  const freqBuf = useRef<Uint8Array | null>(null);
  const waveBuf = useRef<Float32Array | null>(null);

  useEffect(() => {
    if (!active) return;
    let raf = 0;

    const draw = () => {
      const graph = graphRef.current;
      const host = bandRef.current;
      const wave = waveRef.current;
      const spec = specRef.current;
      const accent = host
        ? cssColor(host, "--accent", "#8eb4d8")
        : "#8eb4d8";
      const danger = host
        ? cssColor(host, "--danger", "#c97a7a")
        : "#c97a7a";
      const line = host
        ? cssColor(host, "--line", "rgba(180, 198, 220, 0.12)")
        : "rgba(180, 198, 220, 0.12)";
      const lineStrong = host
        ? cssColor(host, "--line-strong", "rgba(180, 198, 220, 0.22)")
        : "rgba(180, 198, 220, 0.22)";

      if (graph && wave) {
        const ctx = wave.getContext("2d");
        if (ctx) {
          const dpr = window.devicePixelRatio || 1;
          const w = wave.clientWidth;
          const h = wave.clientHeight;
          if (
            wave.width !== Math.floor(w * dpr) ||
            wave.height !== Math.floor(h * dpr)
          ) {
            wave.width = Math.floor(w * dpr);
            wave.height = Math.floor(h * dpr);
          }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, w, h);

          ctx.strokeStyle = line;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, h / 2);
          ctx.lineTo(w, h / 2);
          ctx.stroke();

          if (!waveBuf.current || waveBuf.current.length !== 256) {
            waveBuf.current = new Float32Array(256);
          }
          graph.getWaveform(waveBuf.current);
          ctx.strokeStyle = accent;
          ctx.globalAlpha = 0.9;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          for (let i = 0; i < waveBuf.current.length; i++) {
            const x = (i / (waveBuf.current.length - 1)) * w;
            const y = h / 2 - waveBuf.current[i]! * (h * 0.4);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }

      if (graph && spec) {
        const ctx = spec.getContext("2d");
        if (ctx) {
          const dpr = window.devicePixelRatio || 1;
          const w = spec.clientWidth;
          const h = spec.clientHeight;
          if (
            spec.width !== Math.floor(w * dpr) ||
            spec.height !== Math.floor(h * dpr)
          ) {
            spec.width = Math.floor(w * dpr);
            spec.height = Math.floor(h * dpr);
            specCol.current = 0;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, w, h);
          } else {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          }

          const bins = graph.frequencyBinCount;
          if (!freqBuf.current || freqBuf.current.length !== bins) {
            freqBuf.current = new Uint8Array(bins);
          }
          graph.getFrequencyBins(freqBuf.current);

          const x = specCol.current % Math.max(1, w);
          for (let y = 0; y < h; y++) {
            const bin = Math.floor((1 - y / h) * (bins * 0.55));
            const v = freqBuf.current[Math.min(bin, bins - 1)]! / 255;
            // Quiet when silent; accent→danger as energy rises
            const alpha = 0.08 + v * 0.72;
            ctx.fillStyle = mixAccent(accent, danger, v * 0.55, alpha);
            ctx.fillRect(x, y, 1, 1);
          }
          ctx.fillStyle = lineStrong;
          ctx.fillRect((x + 1) % Math.max(1, w), 0, 1, h);
          specCol.current = x + 1;
        }
      }

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [active, graphRef]);

  const peakPct = Math.min(100, level.peak * 100);
  const rmsPct = Math.min(100, level.rms * 140);

  return (
    <div
      className={`audio-meters${compact ? " audio-meters-compact" : ""}`}
      ref={bandRef}
    >
      <div className="audio-meter-stage">
        <canvas ref={waveRef} className="audio-canvas audio-wave" />
        <canvas ref={specRef} className="audio-canvas audio-spec" />
      </div>
      <div className="audio-level-strip" aria-hidden>
        {!compact && (
          <span className="audio-level-strip-label">{t("audio.levels")}</span>
        )}
        <div className="audio-level-tracks">
          <div className="audio-level-row">
            {!compact && (
              <span className="audio-level-row-label">{t("audio.peak")}</span>
            )}
            <div className="audio-level-track">
              <div
                className="audio-level-fill peak"
                style={{ width: `${peakPct}%` }}
              />
            </div>
          </div>
          <div className="audio-level-row">
            {!compact && (
              <span className="audio-level-row-label">{t("audio.rms")}</span>
            )}
            <div className="audio-level-track">
              <div
                className="audio-level-fill rms"
                style={{ width: `${rmsPct}%` }}
              />
            </div>
          </div>
        </div>
        <div className="audio-level-db mono">
          {level.peakDb.toFixed(0)} / {level.rmsDb.toFixed(0)} dB
        </div>
      </div>
    </div>
  );
}
