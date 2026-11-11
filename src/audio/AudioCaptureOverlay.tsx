import { createPortal } from "react-dom";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFocusTrap } from "../ui/useFocusTrap";
import { overlayDismissAction, type DismissSource } from "./overlayDismiss";
import { useTranslation } from "react-i18next";
import { AudioMeters } from "./AudioMeters";
import { MeetingReview } from "./MeetingReview";
import {
  cancelMeetingTranscription,
  commitMeetingReview,
  runMeetingPipeline,
  type MeetingPipelineProgress,
  type MeetingReviewState,
} from "./meetingPipeline";
import { formatAudioEmbed, useAudioNote } from "./useAudioNote";

export type AudioCaptureMode = "audio" | "meeting";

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
  /** Audio note (default) or full meeting capture (#118). */
  mode?: AudioCaptureMode;
  /** After a meeting note is written/opened. */
  onMeetingNoteReady?: (notePath: string) => void;
  /** Library: skip recording and process an existing media file. */
  existingMedia?: { path: string; label: string } | null;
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
  mode = "audio",
  onMeetingNoteReady,
  existingMedia = null,
}: Props) {
  const { t } = useTranslation();
  const note = useAudioNote();
  const meeting = mode === "meeting";

  const [pipelineMsg, setPipelineMsg] = useState<string | null>(null);
  const [pipelineBusy, setPipelineBusy] = useState(false);
  const [review, setReview] = useState<MeetingReviewState | null>(null);
  const [commitBusy, setCommitBusy] = useState(false);
  const startedExisting = useRef(false);

  const phaseLabel = useMemo(() => {
    if (pipelineBusy) return t("meeting.processing");
    if (review) return t("meeting.reviewPhase");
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
  }, [note.phase, pipelineBusy, review, t]);

  const panelRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(panelRef, open);

  const resetMeetingUi = () => {
    setPipelineMsg(null);
    setPipelineBusy(false);
    setReview(null);
    setCommitBusy(false);
    startedExisting.current = false;
  };

  const handleClose = () => {
    if (pipelineBusy) {
      void cancelMeetingTranscription();
    }
    note.cancel();
    resetMeetingUi();
    onClose();
  };

  const startMeetingFromMedia = async (mediaPath: string, label: string) => {
    setPipelineBusy(true);
    setReview(null);
    setPipelineMsg(t("meeting.processing"));
    const result = await runMeetingPipeline({
      audioPath: mediaPath,
      audioLabel: label,
      onProgress: (p: MeetingPipelineProgress) => {
        setPipelineMsg(p.message);
      },
    });
    setPipelineBusy(false);
    if (result.kind === "review") {
      setReview(result.state);
      setPipelineMsg(null);
      onMeetingNoteReady?.(result.state.notePath);
      return;
    }
    if (result.kind === "cancelled") {
      onMeetingNoteReady?.(result.notePath);
      resetMeetingUi();
      onClose();
      return;
    }
    onError?.(result.message);
    if (result.notePath) onMeetingNoteReady?.(result.notePath);
    resetMeetingUi();
    onClose();
  };

  const handleStop = async () => {
    // Meeting: save audio without the short final Whisper pass — pipeline does timed STT.
    const result = await note.stopRecording({
      transcribeFinal: !meeting,
    });
    if (result) onSavedMedia?.();
    if (meeting && result) {
      await startMeetingFromMedia(result.mediaPath, result.label);
    }
  };

  // Backdrop / Escape never discard a recording (#59).
  const dismissRef = useRef<(source: DismissSource) => void>(() => {});
  dismissRef.current = (source) => {
    if (pipelineBusy || review) {
      if (source === "escape" && !pipelineBusy) handleClose();
      return;
    }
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

  useEffect(() => {
    if (!open) {
      resetMeetingUi();
      return;
    }
    if (meeting && existingMedia && !startedExisting.current) {
      startedExisting.current = true;
      void startMeetingFromMedia(existingMedia.path, existingMedia.label);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- start once per open+media
  }, [open, meeting, existingMedia?.path]);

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

  const handleConfirmReview = async (edits: {
    title: string;
    summary: string;
    actions: import("./meetingNote").MeetingActionDraft[];
  }) => {
    if (!review) return;
    setCommitBusy(true);
    try {
      const path = await commitMeetingReview(review, edits);
      onMeetingNoteReady?.(path);
      note.reset();
      resetMeetingUi();
      onClose();
    } catch (e) {
      onError?.(e instanceof Error ? e.message : String(e));
    } finally {
      setCommitBusy(false);
    }
  };

  const handleSaveWithoutActions = async () => {
    if (!review) return;
    await handleConfirmReview({
      title: review.title,
      summary: review.summary,
      actions: review.actions.map((a) => ({ ...a, include: false })),
    });
  };

  return createPortal(
    <div
      className="audio-capture-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={meeting ? t("meeting.title") : t("media.audioNote")}
    >
      <div
        className="audio-capture-backdrop"
        onClick={() => dismissRef.current("backdrop")}
      />
      <div
        className={`audio-capture-panel${review ? " meeting-wide" : ""}`}
        ref={panelRef}
      >
        <header className="audio-capture-header">
          <div className="audio-capture-brand">
            <span className="audio-capture-title">
              {meeting ? t("meeting.title") : t("media.audioNote")}
            </span>
            <span
              className={`audio-capture-phase${note.isRecording ? " live" : ""}`}
            >
              {phaseLabel}
            </span>
          </div>
          <div className="audio-capture-meta mono">
            {!existingMedia && <span>{formatElapsed(note.elapsedMs)}</span>}
            {note.sampleRate > 0 && (
              <span>{Math.round(note.sampleRate / 1000)} → 16 kHz</span>
            )}
          </div>
        </header>

        {review ? (
          <MeetingReview
            state={review}
            busy={commitBusy}
            onConfirm={(edits) => void handleConfirmReview(edits)}
            onDiscardActions={() => void handleSaveWithoutActions()}
          />
        ) : pipelineBusy ? (
          <div className="audio-capture-transcript">
            <div className="audio-transcript-label">
              {t("meeting.processing")}
            </div>
            <div className="audio-transcript-body">
              {pipelineMsg || t("common.working")}
            </div>
            <div className="audio-capture-actions" style={{ marginTop: "1rem" }}>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => void cancelMeetingTranscription()}
              >
                {t("meeting.cancelTranscription")}
              </button>
            </div>
          </div>
        ) : (
          <>
            {!existingMedia && (
              <AudioMeters
                graphRef={note.graphRef}
                level={note.level}
                active={note.isRecording}
              />
            )}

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
                    : note.statusMessage ||
                      (meeting
                        ? t("meeting.pressRecord")
                        : t("dictation.pressRecord"))}
                {!note.liveTranscript && note.livePending && (
                  <span className="audio-transcript-pending"> …</span>
                )}
              </div>
            </div>

            <footer className="audio-capture-footer">
              {!meeting && (
                <label className="audio-live-toggle">
                  <input
                    type="checkbox"
                    checked={note.liveEnabled}
                    disabled={note.isBusy && note.phase !== "recording"}
                    onChange={(e) => note.setLiveEnabled(e.target.checked)}
                  />
                  <span>{t("audio.liveTranscript")}</span>
                </label>
              )}
              {meeting && (
                <span className="muted" style={{ fontSize: "0.8125rem" }}>
                  {t("meeting.recordHint")}
                </span>
              )}

              <div className="audio-capture-actions">
                {!meeting && note.phase === "ready" && note.result ? (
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
                ) : !existingMedia ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleStart}
                  >
                    {meeting ? t("meeting.record") : t("audio.record")}
                  </button>
                ) : null}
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
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
