import { useEffect, useRef } from "react";
import type { CaptureGraph, LevelSnapshot } from "./captureGraph";

type Props = {
  graphRef: React.MutableRefObject<CaptureGraph | null>;
  level: LevelSnapshot;
  active: boolean;
};

export function AudioMeters({ graphRef, level, active }: Props) {
  const waveRef = useRef<HTMLCanvasElement>(null);
  const specRef = useRef<HTMLCanvasElement>(null);
  const specCol = useRef(0);
  const freqBuf = useRef<Uint8Array | null>(null);
  const waveBuf = useRef<Float32Array | null>(null);

  useEffect(() => {
    if (!active) return;
    let raf = 0;

    const draw = () => {
      const graph = graphRef.current;
      const wave = waveRef.current;
      const spec = specRef.current;
      if (graph && wave) {
        const ctx = wave.getContext("2d");
        if (ctx) {
          const dpr = window.devicePixelRatio || 1;
          const w = wave.clientWidth;
          const h = wave.clientHeight;
          if (wave.width !== Math.floor(w * dpr) || wave.height !== Math.floor(h * dpr)) {
            wave.width = Math.floor(w * dpr);
            wave.height = Math.floor(h * dpr);
          }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, w, h);
          ctx.strokeStyle = "rgba(142, 180, 216, 0.22)";
          ctx.beginPath();
          ctx.moveTo(0, h / 2);
          ctx.lineTo(w, h / 2);
          ctx.stroke();

          if (!waveBuf.current || waveBuf.current.length !== 256) {
            waveBuf.current = new Float32Array(256);
          }
          graph.getWaveform(waveBuf.current);
          ctx.strokeStyle = getComputedStyle(wave).getPropertyValue("--accent").trim() || "#8eb4d8";
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          for (let i = 0; i < waveBuf.current.length; i++) {
            const x = (i / (waveBuf.current.length - 1)) * w;
            const y = h / 2 - waveBuf.current[i]! * (h * 0.42);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }

      if (graph && spec) {
        const ctx = spec.getContext("2d");
        if (ctx) {
          const dpr = window.devicePixelRatio || 1;
          const w = spec.clientWidth;
          const h = spec.clientHeight;
          if (spec.width !== Math.floor(w * dpr) || spec.height !== Math.floor(h * dpr)) {
            spec.width = Math.floor(w * dpr);
            spec.height = Math.floor(h * dpr);
            specCol.current = 0;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.fillStyle = "rgba(12, 14, 18, 0.95)";
            ctx.fillRect(0, 0, w, h);
          } else {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          }

          const bins = graph.frequencyBinCount;
          if (!freqBuf.current || freqBuf.current.length !== bins) {
            freqBuf.current = new Uint8Array(bins);
          }
          graph.getFrequencyBins(freqBuf.current);

          const x = specCol.current % Math.max(1, w);
          // Scroll: draw one column of spectrum (lower freqs at bottom)
          for (let y = 0; y < h; y++) {
            const bin = Math.floor((1 - y / h) * (bins * 0.55));
            const v = freqBuf.current[Math.min(bin, bins - 1)]! / 255;
            const r = Math.floor(40 + v * 100);
            const g = Math.floor(80 + v * 120);
            const b = Math.floor(120 + v * 110);
            ctx.fillStyle = `rgb(${r},${g},${b})`;
            ctx.fillRect(x, y, 1, 1);
          }
          // Scan line
          ctx.fillStyle = "rgba(232, 237, 245, 0.35)";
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
    <div className="audio-meters">
      <div className="audio-meter-panel">
        <div className="audio-meter-label">Waveform</div>
        <canvas ref={waveRef} className="audio-canvas audio-wave" />
      </div>
      <div className="audio-meter-panel audio-spec-panel">
        <div className="audio-meter-label">Spectrogram</div>
        <canvas ref={specRef} className="audio-canvas audio-spec" />
      </div>
      <div className="audio-level-rail" aria-hidden>
        <div className="audio-meter-label">Levels</div>
        <div className="audio-level-bars">
          <div className="audio-level-track">
            <div
              className="audio-level-fill peak"
              style={{ height: `${peakPct}%` }}
            />
          </div>
          <div className="audio-level-track">
            <div
              className="audio-level-fill rms"
              style={{ height: `${rmsPct}%` }}
            />
          </div>
        </div>
        <div className="audio-level-readouts mono">
          <div>
            <span className="audio-meter-label">Peak</span>
            <span>{level.peakDb.toFixed(1)} dB</span>
          </div>
          <div>
            <span className="audio-meter-label">RMS</span>
            <span>{level.rmsDb.toFixed(1)} dB</span>
          </div>
        </div>
      </div>
    </div>
  );
}
