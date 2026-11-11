/**
 * Meeting capture orchestrator: timed Whisper → Assist summary/actions (#118).
 */
import {
  assistComplete,
  assistStatus,
  SYSTEM_SUMMARIZE,
} from "../assist/api";
import { t } from "../i18n";
import { localVault } from "../vault/api";
import {
  cancelWhisperTranscribe,
  ensureWhisperModel,
  onWhisperTranscribeProgress,
  transcribeMediaTimed,
  type TimedTranscript,
} from "./api";
import {
  buildMeetingNoteBody,
  chunkTranscriptForAssist,
  defaultMeetingTitle,
  MEETING_ACTIONS_SYSTEM,
  MEETING_SUMMARY_SYSTEM,
  meetingNotePath,
  mergeChunkSummaries,
  parseMeetingActions,
  transcriptFromSegments,
  type MeetingActionDraft,
  type MeetingNoteParts,
} from "./meetingNote";
import type { TranscriptSegment } from "./transcriptTimestamps";

export type MeetingPipelinePhase =
  | "idle"
  | "ensuring-model"
  | "transcribing"
  | "summarizing"
  | "extracting-actions"
  | "review"
  | "writing"
  | "done"
  | "cancelled"
  | "error";

export type MeetingPipelineProgress = {
  phase: MeetingPipelinePhase;
  message: string;
};

export type MeetingReviewState = {
  notePath: string;
  title: string;
  audioPath: string;
  audioLabel: string;
  summary: string;
  actions: MeetingActionDraft[];
  transcriptMarkdown: string;
  assistUnavailable: boolean;
};

export type MeetingPipelineResult =
  | { kind: "review"; state: MeetingReviewState }
  | { kind: "cancelled"; notePath: string; audioPath: string }
  | { kind: "error"; message: string; notePath?: string };

function toTsSegments(
  timed: TimedTranscript,
): TranscriptSegment[] {
  return timed.segments.map((s) => ({
    startMs: s.startMs,
    endMs: s.endMs,
    text: s.text,
  }));
}

async function assistReady(): Promise<boolean> {
  try {
    const s = await assistStatus();
    return Boolean(s.ready);
  } catch {
    return false;
  }
}

async function summarizeTranscript(
  transcript: string,
  onProgress: (p: MeetingPipelineProgress) => void,
): Promise<string> {
  const chunks = chunkTranscriptForAssist(transcript);
  if (chunks.length === 0) return "";
  if (chunks.length === 1) {
    onProgress({
      phase: "summarizing",
      message: t("meeting.summarizing"),
    });
    const result = await assistComplete({
      messages: [{ role: "user", content: chunks[0]! }],
      system: MEETING_SUMMARY_SYSTEM,
      maxTokens: 512,
      useWeb: false,
    });
    return result.text?.trim() ?? "";
  }

  const partials: string[] = [];
  for (let i = 0; i < chunks.length; i++) {
    onProgress({
      phase: "summarizing",
      message: t("meeting.summarizingChunk", {
        current: i + 1,
        total: chunks.length,
      }),
    });
    const result = await assistComplete({
      messages: [{ role: "user", content: chunks[i]! }],
      system: SYSTEM_SUMMARIZE,
      maxTokens: 384,
      useWeb: false,
    });
    const piece = result.text?.trim();
    if (piece) partials.push(piece);
  }
  const merged = mergeChunkSummaries(partials);
  onProgress({
    phase: "summarizing",
    message: t("meeting.summarizingMerge"),
  });
  const final = await assistComplete({
    messages: [{ role: "user", content: merged }],
    system: MEETING_SUMMARY_SYSTEM,
    maxTokens: 512,
    useWeb: false,
  });
  return final.text?.trim() || merged;
}

async function extractActions(
  transcript: string,
  onProgress: (p: MeetingPipelineProgress) => void,
): Promise<MeetingActionDraft[]> {
  const chunks = chunkTranscriptForAssist(transcript);
  const collected: MeetingActionDraft[] = [];
  let n = 0;
  for (let i = 0; i < chunks.length; i++) {
    onProgress({
      phase: "extracting-actions",
      message:
        chunks.length > 1
          ? t("meeting.extractingChunk", {
              current: i + 1,
              total: chunks.length,
            })
          : t("meeting.extractingActions"),
    });
    const result = await assistComplete({
      messages: [{ role: "user", content: chunks[i]! }],
      system: MEETING_ACTIONS_SYSTEM,
      maxTokens: 512,
      useWeb: false,
    });
    for (const a of parseMeetingActions(result.text ?? "")) {
      collected.push({ ...a, id: `a${n++}` });
    }
  }
  // Dedupe by normalized text
  const seen = new Set<string>();
  const out: MeetingActionDraft[] = [];
  for (const a of collected) {
    const key = a.text.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(a);
  }
  return out;
}

/**
 * Create a meeting note with audio embed, run timed transcription (+ Assist
 * when ready), then return a review state. Does not write summary/actions
 * until {@link commitMeetingReview}.
 */
export async function runMeetingPipeline(opts: {
  audioPath: string;
  audioLabel: string;
  title?: string;
  /** Existing note to update; otherwise create under Meetings/. */
  notePath?: string;
  onProgress?: (p: MeetingPipelineProgress) => void;
}): Promise<MeetingPipelineResult> {
  const onProgress = opts.onProgress ?? (() => {});
  const when = new Date();
  const title = opts.title?.trim() || defaultMeetingTitle(when);
  let notePath = opts.notePath?.trim() || meetingNotePath(when, title);

  const seedBody = buildMeetingNoteBody({
    title,
    audioPath: opts.audioPath,
    audioLabel: opts.audioLabel,
    summary: null,
    actions: [],
    transcriptMarkdown: "",
    assistUnavailableNote: t("meeting.processingPlaceholder"),
  });

  try {
    if (opts.notePath?.trim()) {
      await localVault.writeNote(notePath, seedBody);
    } else {
      const created = await localVault.createNote(notePath, null, seedBody);
      notePath = created.path;
    }
  } catch (e) {
    return {
      kind: "error",
      message: e instanceof Error ? e.message : String(e),
    };
  }

  try {
    onProgress({
      phase: "ensuring-model",
      message: t("meeting.ensuringWhisper"),
    });
    await ensureWhisperModel();

    onProgress({
      phase: "transcribing",
      message: t("meeting.transcribing"),
    });
    const unlisten = await onWhisperTranscribeProgress((msg) => {
      onProgress({ phase: "transcribing", message: msg });
    });

    let timed: TimedTranscript;
    try {
      timed = await transcribeMediaTimed(opts.audioPath);
    } finally {
      unlisten();
    }

    if (timed.cancelled) {
      const partial = transcriptFromSegments(toTsSegments(timed));
      const body = buildMeetingNoteBody({
        title,
        audioPath: opts.audioPath,
        audioLabel: opts.audioLabel,
        summary: null,
        actions: [],
        transcriptMarkdown: partial,
        assistUnavailableNote: t("meeting.transcribeCancelled"),
      });
      await localVault.writeNote(notePath, body);
      onProgress({
        phase: "cancelled",
        message: t("meeting.transcribeCancelled"),
      });
      return {
        kind: "cancelled",
        notePath,
        audioPath: opts.audioPath,
      };
    }

    const transcriptMarkdown = transcriptFromSegments(toTsSegments(timed));
    // Persist audio + transcript before Assist so cancel/crash keeps them.
    {
      const body = buildMeetingNoteBody({
        title,
        audioPath: opts.audioPath,
        audioLabel: opts.audioLabel,
        summary: null,
        actions: [],
        transcriptMarkdown,
        assistUnavailableNote: t("meeting.transcriptReady"),
      });
      await localVault.writeNote(notePath, body);
    }

    const ready = await assistReady();
    let summary = "";
    let actions: MeetingActionDraft[] = [];
    let assistUnavailable = false;

    if (!ready) {
      assistUnavailable = true;
      onProgress({
        phase: "review",
        message: t("meeting.noAssistModel"),
      });
    } else {
      try {
        summary = await summarizeTranscript(
          timed.text || transcriptMarkdown,
          onProgress,
        );
        actions = await extractActions(
          timed.text || transcriptMarkdown,
          onProgress,
        );
      } catch (e) {
        assistUnavailable = true;
        summary = "";
        actions = [];
        onProgress({
          phase: "review",
          message:
            e instanceof Error ? e.message : t("meeting.assistFailed"),
        });
      }
    }

    onProgress({ phase: "review", message: t("meeting.readyToReview") });
    return {
      kind: "review",
      state: {
        notePath,
        title,
        audioPath: opts.audioPath,
        audioLabel: opts.audioLabel,
        summary,
        actions,
        transcriptMarkdown,
        assistUnavailable,
      },
    };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    onProgress({ phase: "error", message });
    return { kind: "error", message, notePath };
  }
}

export async function commitMeetingReview(
  state: MeetingReviewState,
  edits: {
    title: string;
    summary: string;
    actions: MeetingActionDraft[];
  },
): Promise<string> {
  const parts: MeetingNoteParts = {
    title: edits.title.trim() || state.title,
    audioPath: state.audioPath,
    audioLabel: state.audioLabel,
    summary: edits.summary.trim() || null,
    actions: edits.actions,
    transcriptMarkdown: state.transcriptMarkdown,
    assistUnavailableNote: state.assistUnavailable
      ? t("meeting.noAssistModel")
      : null,
  };
  const body = buildMeetingNoteBody(parts);
  await localVault.writeNote(state.notePath, body);
  return state.notePath;
}

export async function cancelMeetingTranscription(): Promise<void> {
  await cancelWhisperTranscribe();
}
