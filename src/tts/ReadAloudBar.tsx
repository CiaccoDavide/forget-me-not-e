import {
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Square,
  Volume2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  readAloudPlayer,
  type PlayerSnapshot,
  type ReadAloudMode,
} from "./player";
import { ttsPlaybackErrorKey } from "./playWav";
import "./readAloud.css";

type Props = {
  markdown: string;
  selection: { from: number; to: number } | null;
  onNeedVoice: () => void;
  onError?: (message: string) => void;
  onStart?: () => void;
};

export function ReadAloudBar({
  markdown,
  selection,
  onNeedVoice,
  onError,
  onStart,
}: Props) {
  const { t } = useTranslation();
  const [snap, setSnap] = useState<PlayerSnapshot>(readAloudPlayer.snapshot());
  const lastErrorRef = useRef<string | null>(null);

  useEffect(() => {
    readAloudPlayer.setLabels({
      todo: t("readAloud.todo"),
      done: t("readAloud.done"),
      codeSkipped: t("readAloud.codeSkipped"),
      mathSkipped: t("readAloud.mathSkipped"),
      image: t("readAloud.image"),
    });
    return readAloudPlayer.onChange(setSnap);
  }, [t]);

  useEffect(() => {
    if (!snap.error || snap.error === lastErrorRef.current) return;
    lastErrorRef.current = snap.error;
    if (snap.error === "no-voice" || snap.error === "sidecar-missing") {
      onNeedVoice();
    } else if (snap.error !== "empty") {
      onError?.(t(ttsPlaybackErrorKey(snap.error)));
    }
  }, [snap.error, onNeedVoice, onError, t]);

  useEffect(() => {
    if (!snap.error) lastErrorRef.current = null;
  }, [snap.error]);

  const start = async (mode: ReadAloudMode) => {
    onStart?.();
    const sel =
      selection && selection.from !== selection.to ? selection : null;
    const cursor = selection ? { from: selection.from, to: selection.from } : undefined;
    const ok = await readAloudPlayer.start(
      markdown,
      mode === "selection" && !sel ? "note" : mode,
      mode === "selection"
        ? (sel ?? undefined)
        : mode === "fromCursor"
          ? cursor
          : undefined,
    );
    if (!ok && readAloudPlayer.snapshot().error === "empty") {
      onError?.(t("readAloud.empty"));
    }
  };

  const active = snap.playing || snap.paused;

  return (
    <div
      className={`read-aloud-bar${active ? " read-aloud-bar--active" : ""}`}
      role="region"
      aria-label={t("readAloud.title")}
    >
      {!active ? (
        <button
          type="button"
          className="btn btn-ghost read-aloud-start"
          title={`${t("readAloud.readNote")} (${t("shortcuts.readAloudKey")})`}
          aria-label={t("readAloud.readNote")}
          onClick={() => void start("note")}
        >
          <Volume2 size={14} aria-hidden />
          <span className="read-aloud-label">{t("readAloud.readNote")}</span>
        </button>
      ) : (
        <>
          <button
            type="button"
            className="btn btn-ghost"
            aria-label={snap.paused ? t("readAloud.resume") : t("readAloud.pause")}
            title={snap.paused ? t("readAloud.resume") : t("readAloud.pause")}
            onClick={() =>
              snap.paused ? readAloudPlayer.resume() : readAloudPlayer.pause()
            }
          >
            {snap.paused ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            aria-label={t("readAloud.stop")}
            title={t("readAloud.stop")}
            onClick={() => void readAloudPlayer.stop()}
          >
            <Square size={14} aria-hidden />
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            aria-label={t("readAloud.prev")}
            title={t("readAloud.prev")}
            onClick={() => void readAloudPlayer.skip(-1)}
          >
            <SkipBack size={14} aria-hidden />
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            aria-label={t("readAloud.next")}
            title={t("readAloud.next")}
            onClick={() => void readAloudPlayer.skip(1)}
          >
            <SkipForward size={14} aria-hidden />
          </button>
          <label className="read-aloud-speed">
            <span className="visually-hidden">{t("readAloud.speed")}</span>
            <select
              value={String(snap.speed)}
              aria-label={t("readAloud.speed")}
              onChange={(e) =>
                readAloudPlayer.setSpeed(Number(e.target.value))
              }
            >
              {readAloudPlayer.speeds().map((s) => (
                <option key={s} value={String(s)}>
                  {s}×
                </option>
              ))}
            </select>
          </label>
          <span className="read-aloud-meta muted" aria-live="polite">
            {snap.voiceLabel
              ? `${snap.voiceLabel} · ${snap.chunkIndex + 1}/${snap.chunkCount}`
              : `${snap.chunkIndex + 1}/${snap.chunkCount}`}
          </span>
        </>
      )}
      {selection && selection.from !== selection.to && !active && (
        <button
          type="button"
          className="btn btn-ghost"
          aria-label={t("readAloud.readSelection")}
          title={t("readAloud.readSelection")}
          onClick={() => void start("selection")}
        >
          {t("readAloud.readSelection")}
        </button>
      )}
    </div>
  );
}

/** Current spoken range for editor/preview highlight. */
export function useReadAloudRange(): {
  from: number;
  to: number;
  text: string;
} | null {
  const [range, setRange] = useState<{
    from: number;
    to: number;
    text: string;
  } | null>(null);
  useEffect(() => {
    return readAloudPlayer.onChange((s) => {
      const c = s.current;
      setRange(
        c && s.playing
          ? { from: c.from, to: c.to, text: c.text }
          : null,
      );
    });
  }, []);
  return range;
}

export function startReadAloud(
  markdown: string,
  mode: ReadAloudMode = "note",
  selection?: { from: number; to: number },
): Promise<boolean> {
  return readAloudPlayer.start(markdown, mode, selection);
}

export function stopReadAloud(): Promise<void> {
  return readAloudPlayer.stop();
}
