import { createPortal } from "react-dom";
import { useMemo } from "react";
import { AudioMeters } from "./AudioMeters";
import { formatAudioEmbed, useAudioNote } from "./useAudioNote";

type Props = {
  open: boolean;
  onClose: () => void;
  onInsert: (markdown: string) => void;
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
  const note = useAudioNote();

  const phaseLabel = useMemo(() => {
    switch (note.phase) {
      case "recording":
        return "REC";
      case "saving":
        return "SAVE";
      case "transcribing":
        return "STT";
      case "ready":
        return "READY";
      case "error":
        return "ERR";
      default:
        return "IDLE";
    }
  }, [note.phase]);

  if (!open) return null;

  const handleClose = () => {
    note.cancel();
    onClose();
  };

  const handleStop = async () => {
    const result = await note.stopRecording({ transcribeFinal: true });
    if (result) onSavedMedia?.();
  };

  const handleInsert = (withTranscript: boolean) => {
    if (!note.result) return;
    const md = formatAudioEmbed(
      note.result.mediaPath,
      note.result.label,
      withTranscript ? note.result.transcript : null,
    );
    onInsert(md);
    note.reset();
    onClose();
  };

  const handleStart = () => {
    void note.startRecording().catch((e) => {
      onError?.(e instanceof Error ? e.message : String(e));
    });
  };

  return createPortal(
    <div className="audio-capture-overlay" role="dialog" aria-modal="true" aria-label="Audio note">
      <div className="audio-capture-backdrop" onClick={handleClose} />
      <div className="audio-capture-panel hud-frame">
        <header className="audio-capture-header">
          <div className="audio-capture-brand">
            <span className="audio-capture-title">Audio note</span>
            <span
              className={`audio-capture-phase${note.isRecording ? " live" : ""}`}
            >
              {phaseLabel}
            </span>
          </div>
          <div className="audio-capture-meta mono">
            <span>{formatElapsed(note.elapsedMs)}</span>
            <span>
              {note.sampleRate
                ? `${Math.round(note.sampleRate / 1000)} kHz → 16 kHz`
                : "— kHz"}
            </span>
            <span>local</span>
          </div>
        </header>

        <AudioMeters
          graphRef={note.graphRef}
          level={note.level}
          active={note.isRecording}
        />

        <div className="audio-capture-transcript">
          <div className="audio-meter-label">
            Transcript
            {note.isRecording && note.liveEnabled ? " · LIVE · 3s" : ""}
          </div>
          <div className="audio-transcript-body">
            {note.phase === "error"
              ? note.error
              : note.liveTranscript
                ? `${note.liveTranscript}${note.livePending ? " …" : ""}`
                : note.statusMessage ||
                  "Start recording. Live STT runs on-device in ~3s windows."}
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
            <span>Live transcript</span>
          </label>

          <div className="audio-capture-actions">
            {note.phase === "ready" && note.result ? (
              <>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => handleInsert(false)}
                >
                  Insert audio only
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => handleInsert(true)}
                >
                  Insert + transcript
                </button>
              </>
            ) : note.isRecording ? (
              <button
                type="button"
                className="btn btn-primary audio-stop-btn"
                onClick={() => void handleStop()}
              >
                Stop
              </button>
            ) : note.phase === "saving" || note.phase === "transcribing" ? (
              <button type="button" className="btn btn-ghost" disabled>
                {note.statusMessage || "Working…"}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleStart}
              >
                Record
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost"
              onClick={handleClose}
              disabled={note.phase === "saving" || note.phase === "transcribing"}
            >
              Cancel
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
