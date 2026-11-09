import { createPortal } from "react-dom";
import { useEffect, useMemo, useRef } from "react";
import { useFocusTrap } from "../ui/useFocusTrap";
import { overlayDismissAction, type DismissSource } from "./overlayDismiss";
import { useTranslation } from "react-i18next";
import { AudioMeters } from "./AudioMeters";
import { formatAudioEmbed, useAudioNote } from "./useAudioNote";

type Props = {
  open: boolean;
  onClose: () => void;
  onInsert: (
    markdown: string,
    meta?: { transcript?: string | null },
  ) => void;
  onError?: (message: string) => void;
  /** Bump media library refresh after save. */
  onSavedMedia?: () => void;
};

function formatElapsed(ms: number): string {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

export function AudioCaptureOverlay({
  open,
  onClose,
  onInsert,
  onError,
  onSavedMedia,
}: Props) {
  const { t } = useTranslation();
  const note = useAudioNote();

  const phaseLabel = useMemo(() => {
    switch (note.phase) {
      case "recording":
        return t("common.recording");
      case "saving":
        return t("common.savingShort");
      case "transcribing":
        return t("common.transcribing");
      case "ready":
        return t("common.ready");
      case "error":
        return t("common.error");
      default:
        return t("common.idle");
    }
  }, [note.phase, t]);

  const panelRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(panelRef, open);

  const handleClose = () => {
    note.cancel();
    onClose();
  };

  const handleStop = async () => {
    const result = await note.stopRecording({ transcribeFinal: true });
    if (result) onSavedMedia?.();
  };

  // Backdrop / Escape never discard a recording (#59).
  const dismissRef = useRef<(source: DismissSource) => void>(() => {});
  dismissRef.current = (source) => {
    const action = overlayDismissAction(note.phase, source);
    if (action === "close") handleClose();
    else if (action === "stop") void handleStop();
  };
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      dismissRef.current("escape");
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);

  if (!open) return null;

  const handleInsert = (withTranscript: boolean) => {
    if (!note.result) return;
    const transcript = withTranscript ? note.result.transcript : null;
    const md = formatAudioEmbed(
      note.result.mediaPath,
      note.result.label,
      transcript,
    );
    onInsert(md, { transcript });
    note.reset();
    onClose();
  };

  const handleStart = () => {
    void note.startRecording().catch((e) => {
      onError?.(e instanceof Error ? e.message : String(e));
    });
  };

  return createPortal(
    <div
      className="audio-capture-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={t("media.audioNote")}
    >
      <div className="audio-capture-backdrop" onClick={() => dismissRef.current("backdrop")} />
      <div className="audio-capture-panel" ref={panelRef}>
        <header className="audio-capture-header">
          <div className="audio-capture-brand">
            <span className="audio-capture-title">{t("media.audioNote")}</span>
            <span
              className={`audio-capture-phase${note.isRecording ? " live" : ""}`}
            >
              {phaseLabel}
            </span>
          </div>
          <div className="audio-capture-meta mono">
            <span>{formatElapsed(note.elapsedMs)}</span>
            {note.sampleRate > 0 && (
              <span>{Math.round(note.sampleRate / 1000)} → 16 kHz</span>
            )}
          </div>
        </header>

        <AudioMeters
          graphRef={note.graphRef}
          level={note.level}
          active={note.isRecording}
        />

        <div className="audio-capture-transcript">
          <div className="audio-transcript-label">
            {note.isRecording && note.liveEnabled
              ? t("audio.transcriptLive")
              : t("audio.transcript")}
          </div>
          <div className="audio-transcript-body">
            {note.phase === "error"
              ? note.error
              : note.liveTranscript
                ? `${note.liveTranscript}${note.livePending ? " …" : ""}`
                : note.statusMessage || t("dictation.pressRecord")}
            {!note.liveTranscript && note.livePending && (
              <span className="audio-transcript-pending"> …</span>
            )}
          </div>
        </div>

        <footer className="audio-capture-footer">
          <label className="audio-live-toggle">
            <input
              type="checkbox"
              checked={note.liveEnabled}
              disabled={note.isBusy && note.phase !== "recording"}
              onChange={(e) => note.setLiveEnabled(e.target.checked)}
            />
            <span>{t("audio.liveTranscript")}</span>
          </label>

          <div className="audio-capture-actions">
            {note.phase === "ready" && note.result ? (
              <>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => handleInsert(false)}
                >
                  {t("audio.insertAudioOnly")}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => handleInsert(true)}
                >
                  {t("audio.insertWithTranscript")}
                </button>
              </>
            ) : note.isRecording ? (
              <button
                type="button"
                className="btn btn-primary audio-stop-btn"
                onClick={() => void handleStop()}
              >
                {t("common.stop")}
              </button>
            ) : note.phase === "saving" || note.phase === "transcribing" ? (
              <button type="button" className="btn btn-ghost" disabled>
                {note.statusMessage || t("common.working")}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleStart}
              >
                {t("audio.record")}
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost"
              onClick={handleClose}
              disabled={
                note.phase === "saving" || note.phase === "transcribing"
              }
            >
              {t("common.cancel")}
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
