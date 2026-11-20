import { indentUnit } from "@codemirror/language";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import { markdown } from "@codemirror/lang-markdown";
import { vaultSyntaxHighlighting } from "./highlightStyle";
import {
  highlightSelectionMatches,
  search,
  searchKeymap,
} from "@codemirror/search";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import CodeMirror from "@uiw/react-codemirror";
import {
  AlignVerticalJustifyCenter,
  ArrowLeft,
  BookOpen,
  CalendarClock,
  CalendarDays,
  Columns2,
  Eye,
  FilePen,
  FileType2,
  Focus,
  Link2,
  List,
  ListTree,
  MessageSquareText,
  MoreHorizontal,
  Plus,
  Sparkles,
  SquarePen,
  Table2,
  Type,
  Volume2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  currentPlatform,
  osDictationHint,
  startOsDictation,
  useCapability,
  useFormFactor,
} from "../app/platform";
import { undo as cmUndo, redo as cmRedo } from "@codemirror/commands";
import { MobileFormatBar } from "./MobileFormatBar";
import {
  cycleHeadingAtLine,
  ensureCheckboxAtLine,
  wrapInlineCode,
} from "./mobileFormat";
import { AudioCaptureOverlay } from "../audio";
import { LiveListenHud } from "../audio/LiveListenHud";
import {
  AssistPanel,
  capRecipeBody,
  type AssistActionHandlers,
  type AssistRecipe,
  type AssistSeed,
} from "../assist";
import {
  extractVoiceStructure,
  useDictation,
  VoiceExtractConfirm,
  type VoiceStructureProposal,
} from "../dictation";
import { getAppConfig } from "../app/config";
import { HistoryModal } from "../history/HistoryModal";
import { modKey } from "../app/shortcuts";
import { autocompletion, completionKeymap } from "@codemirror/autocomplete";
import { backlinksFor } from "../meta/backlinks";
import {
  unlinkedMentionsFor,
  type UnlinkedHit,
} from "../meta/unlinkedMentions";
import { bodiesFromCorpus } from "../meta/transclusion";
import { relatedNotesFor, type SimilarNote } from "../meta/relatedNotes";
import { semanticIndexSimilarNotes } from "../assist/semanticIndex";
import { parsePdfLink } from "../pdf/parsePdfLink";
import { PdfPane } from "../pdf/PdfPane";
import {
  importMediaFile,
  isEditorDropFile,
} from "../media/embed";
import {
  isRemoteVideoUrl,
  markdownForRemoteVideoUrl,
  remoteVideoEmbed,
} from "../media/videoEmbed";
import type { EventItem } from "../events/types";
import type { IndexedNote, VaultIndex } from "../meta/types";
import { linkCompletionSource, type LinkCompletionData } from "./completions/linkSource";
import { canvasFenceStub, hasCanvasFence } from "../canvas";
import { cardFenceStub, collectCardsFromDocs } from "../cards";
import { CARD_DRAFT_PROMPT, appendCardsToNote, type CardDraft } from "../assist/cardDrafts";
import { FLASHCARDS_RECIPE_ID } from "../assist/recipes";
import { scriptStub, type ScriptKind } from "../scripts";
import {
  naturalDateToIso,
  parseNaturalDate,
} from "../calendar/nlDate";
import { composeEventMarker, setEventOnLine } from "../events/parse";
import { setFocusOnLine } from "../focus/parse";
import type { SearchCorpus } from "../search/types";
import { breadcrumbSegments } from "../vault/breadcrumb";
import {
  composeDueIso,
  parseDueIso,
  parseRecurrence,
  setDeferOnLine,
  setDueOnLine,
  setRecurrenceOnLine,
  setWaitingOnLine,
  TASK_LINE_RE,
  toggleTaskAt,
  toggleTaskAtCursorLine,
} from "../tasks/parse";
import {
  parseRecurrenceToken,
  type RecurrenceRule,
  type TaskItem,
} from "../tasks/types";
import { ensureNotificationPermission } from "../tasks/notifications";
import { IconBtn } from "../ui/IconBtn";
import { ToolbarMenu, type ToolbarMenuItem } from "../ui/ToolbarMenu";
import { useDialog } from "../ui/useDialog";
import type { EditorViewMode } from "../vault/types";
import { BacklinksPanel } from "./BacklinksPanel";
import { RelatedNotesPanel } from "./RelatedNotesPanel";
import {
  exportNoteAsDocx,
  exportNoteAsHtml,
  printNoteAsPdf,
} from "./exportNote";
import {
  applyMarkdownFormat,
  type FormatKind,
} from "./formatMarkdown";
import { HeadingOutline } from "./HeadingOutline";
import { MarkdownPreview } from "./MarkdownPreview";
import { EditorStatusBar } from "./EditorStatusBar";
import { MetaBar } from "./MetaBar";
import { parseHeadings } from "./parseHeadings";
import {
  ReadAloudBar,
  startReadAloud,
  stopReadAloud,
  useReadAloudRange,
} from "../tts/ReadAloudBar";
import { exportNoteAsAudio } from "../tts/exportAudio";
import { readAloudHighlight, setReadAloudRange } from "../tts/highlight";
import { readAloudPlayer } from "../tts/player";

type Props = {
  notePath: string;
  noteName: string;
  /** Focus sidebar tree on a folder (null = vault root). */
  onSelectFolder?: (folderPath: string | null) => void;
  content: string;
  notes: { path: string; name: string }[];
  indexedNotes?: IndexedNote[];
  viewMode: EditorViewMode;
  onViewModeChange: (mode: EditorViewMode) => void;
  /** When false, hide the split toggle (phone shell — #139). */
  allowSplit?: boolean;
  /** Phone back control: return to the notes list (#139). */
  onBack?: () => void;
  /** Preview-only readable mode. */
  readable?: boolean;
  onReadableChange?: (enabled: boolean) => void;
  /** Distraction-free Zen writing mode. */
  zen?: boolean;
  onZenChange?: (enabled: boolean) => void;
  zenTypewriter?: boolean;
  onZenTypewriterChange?: (enabled: boolean) => void;
  onContentChange: (value: string) => void;
  onSaved: () => void;
  onRename: () => void;
  onDuplicate: () => void;
  onReveal: () => void;
  revealLabel: string;
  onDelete: () => void;
  onOpenNote: (path: string, opts?: { line?: number }) => void;
  vaultIndex?: VaultIndex | null;
  tasks?: TaskItem[];
  events?: EventItem[];
  onCreateWiki?: (target: string) => void;
  onError?: (message: string) => void;
  dirty: boolean;
  saving: boolean;
  fontSize?: number;
  tabWidth?: number;
  /** Browser spellcheck on the CodeMirror contenteditable. */
  spellcheck?: boolean;
  /** 0-based line to reveal once after open from search. */
  revealLine?: number | null;
  onRevealLineDone?: () => void;
  /** UTF-16 caret offset after template create/insert (#116). */
  revealCursor?: number | null;
  onRevealCursorDone?: () => void;
  /** Open Focus panel with a countdown linked to this note. */
  /** Start focus countdown; duration in milliseconds. */
  onStartFocus?: (
    ms: number,
    opts?: { lineIndex?: number | null },
  ) => void;
  /** Bump media library after an audio note is saved. */
  onMediaSaved?: () => void;
  /** Open the full-pane tmn-canvas board editor. */
  onOpenBoard?: () => void;
  /** Open Library from the preview lightbox (#125). */
  onOpenLibrary?: (mediaPath: string) => void;
  modifiedMs?: number | null;
  onOpenShortcuts?: () => void;
  /** When false, hold-⌘L push-to-talk is disabled (e.g. command overlay open). */
  holdDictateEnabled?: boolean;
  /** External request to open Assist (e.g. ⌘⇧A). */
  assistOpenRequest?: number;
  pinned?: boolean;
  onTogglePin?: () => void;
  noteTemplates?: { id: string; name: string; body: string }[];
  /** Builtin + user Assist recipe presets. */
  assistRecipes?: AssistRecipe[];
  /** Live vault search corpus for Assist vault context. */
  corpus?: SearchCorpus | null;
  /** Vault mutation handlers for Assist actions (Settings-gated). */
  assistActionHandlers?: AssistActionHandlers | null;
  onAssistMessage?: (message: string) => void;
  /** Wrap a plain mention in another note as [[wiki]] (after confirm in Workspace). */
  onWrapUnlinked?: (hit: UnlinkedHit) => void;
  /** When true, Note menu exposes File to… for Inbox filing. */
  isInboxNote?: boolean;
  onFileInbox?: (
    target: "daily" | "folder" | "note",
    ctx: { selection: string; cursorOffset: number },
  ) => void;
  /** Open Settings → Read aloud when no Voice is installed (#87). */
  onOpenReadAloudSettings?: () => void;
};

export function NoteEditor({
  notePath,
  noteName,
  content,
  notes,
  indexedNotes = [],
  viewMode,
  onViewModeChange,
  allowSplit = true,
  onBack,
  readable = false,
  onReadableChange,
  zen = false,
  onZenChange,
  zenTypewriter = true,
  onZenTypewriterChange,
  onContentChange,
  onSaved,
  onRename,
  onDuplicate,
  onReveal,
  revealLabel,
  onDelete,
  onOpenNote,
  vaultIndex = null,
  tasks = [],
  events = [],
  onSelectFolder,
  onCreateWiki,
  onError,
  dirty,
  saving,
  fontSize = 13.5,
  tabWidth = 2,
  spellcheck = true,
  revealLine = null,
  onRevealLineDone,
  revealCursor = null,
  onRevealCursorDone,
  onStartFocus,
  onMediaSaved,
  onOpenBoard,
  onOpenLibrary,
  modifiedMs = null,
  onOpenShortcuts,
  holdDictateEnabled = true,
  assistOpenRequest = 0,
  pinned = false,
  onTogglePin,
  noteTemplates = [],
  assistRecipes = [],
  corpus = null,
  assistActionHandlers = null,
  onAssistMessage,
  onWrapUnlinked,
  isInboxNote = false,
  onFileInbox,
  onOpenReadAloudSettings,
}: Props) {
  const { t, i18n } = useTranslation();
  const mode = viewMode;
  const { dialog, prompt } = useDialog();
  const viewRef = useRef<EditorView | null>(null);
  const [selection, setSelection] = useState<{ from: number; to: number } | null>(
    null,
  );
  const speakRange = useReadAloudRange();
  const followSpeakRef = useRef(true);
  const onOpenReadAloudSettingsRef = useRef(onOpenReadAloudSettings);
  onOpenReadAloudSettingsRef.current = onOpenReadAloudSettings;
  const [audioCaptureOpen, setAudioCaptureOpen] = useState(false);
  const [meetingCaptureOpen, setMeetingCaptureOpen] = useState(false);
  const [assistOpen, setAssistOpen] = useState(false);
  const [assistSeed, setAssistSeed] = useState<AssistSeed | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [voiceInsert, setVoiceInsert] = useState<{
    transcript: string;
    from: number;
    to: number;
  } | null>(null);
  const [voiceProposal, setVoiceProposal] =
    useState<VoiceStructureProposal | null>(null);
  const [voiceExtractBusy, setVoiceExtractBusy] = useState(false);
  const selectionRangeRef = useRef<{ from: number; to: number } | null>(null);
  const previewPaneRef = useRef<HTMLDivElement | null>(null);
  const dueInputRef = useRef<HTMLInputElement | null>(null);
  const dueTimeRef = useRef<HTMLInputElement | null>(null);
  const eventInputRef = useRef<HTMLInputElement | null>(null);
  const eventTimeRef = useRef<HTMLInputElement | null>(null);
  const eventTitleRef = useRef<HTMLInputElement | null>(null);
  const [editorEpoch, setEditorEpoch] = useState(0);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [backlinksOpen, setBacklinksOpen] = useState(false);
  const [pdfOpen, setPdfOpen] = useState(false);
  const pdfPath = useMemo(() => parsePdfLink(content), [content]);
  useEffect(() => {
    if (!pdfPath) setPdfOpen(false);
  }, [pdfPath]);
  const [dictateHint, setDictateHint] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState(false);
  const [audioExportProgress, setAudioExportProgress] = useState<string | null>(
    null,
  );
  const audioExportCancel = useRef<{ cancelled: boolean } | null>(null);
  const dictateHintTimer = useRef<number | null>(null);
  const {
    phase: dictatePhase,
    statusMessage: dictateStatus,
    error: dictateError,
    isBusy: dictateBusy,
    isRecording: dictateRecording,
    liveTranscript: dictateLive,
    livePending: dictateLivePending,
    level: dictateLevel,
    graphRef: dictateGraphRef,
    startRecording: startLocalRecording,
    stopAndTranscribe,
    cancel: cancelDictation,
  } = useDictation();
  const dictatePttHeld = useRef(false);
  const contentRef = useRef(content);
  contentRef.current = content;
  const onContentChangeRef = useRef(onContentChange);
  onContentChangeRef.current = onContentChange;

  const headings = useMemo(() => parseHeadings(content), [content]);
  const backlinks = useMemo(
    () => backlinksFor(notePath, indexedNotes),
    [notePath, indexedNotes],
  );
  const [unlinkedMinLength, setUnlinkedMinLength] = useState(3);
  const unlinked = useMemo(
    () =>
      unlinkedMentionsFor(notePath, corpus, {
        minLength: unlinkedMinLength,
        maxHits: 40,
      }),
    [notePath, corpus, unlinkedMinLength],
  );
  // Similar content from the opt-in semantic index (#183); [] when off.
  const [similarNotes, setSimilarNotes] = useState<SimilarNote[]>([]);
  useEffect(() => {
    let live = true;
    setSimilarNotes([]);
    void semanticIndexSimilarNotes(notePath)
      .then((s) => {
        if (live) setSimilarNotes(s);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [notePath]);
  const related = useMemo(
    () => relatedNotesFor(notePath, indexedNotes, 8, similarNotes),
    [notePath, indexedNotes, similarNotes],
  );

  const jumpToHeading = useCallback((line: number) => {
    const totalLines = Math.max(1, contentRef.current.split("\n").length);
    const ratio = Math.min(1, Math.max(0, line / Math.max(1, totalLines - 1)));

    const view = viewRef.current;
    if (view) {
      const doc = view.state.doc;
      const lineNo = Math.min(line + 1, doc.lines);
      const docLine = doc.line(lineNo);
      view.dispatch({
        selection: { anchor: docLine.from },
        effects: EditorView.scrollIntoView(docLine.from, { y: "center" }),
      });
      view.focus();
    }

    const preview = previewPaneRef.current;
    if (preview) {
      const max = preview.scrollHeight - preview.clientHeight;
      preview.scrollTop = Math.max(0, max) * ratio;
    }
  }, []);

  useEffect(() => {
    if (mode !== "split") return;

    const preview = previewPaneRef.current;
    const view = viewRef.current;
    if (!preview || !view) return;

    const editorScroll = view.scrollDOM;
    let syncingFrom: "editor" | "preview" | null = null;
    let raf = 0;

    const ratioOf = (el: HTMLElement) => {
      const max = el.scrollHeight - el.clientHeight;
      if (max <= 0) return 0;
      return el.scrollTop / max;
    };

    const applyRatio = (el: HTMLElement, ratio: number) => {
      const max = el.scrollHeight - el.clientHeight;
      el.scrollTop = Math.max(0, max) * ratio;
    };

    const clearSync = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        syncingFrom = null;
        raf = 0;
      });
    };

    const onEditorScroll = () => {
      if (syncingFrom === "preview") return;
      syncingFrom = "editor";
      applyRatio(preview, ratioOf(editorScroll));
      clearSync();
    };

    const onPreviewScroll = () => {
      if (syncingFrom === "editor") return;
      syncingFrom = "preview";
      applyRatio(editorScroll, ratioOf(preview));
      clearSync();
    };

    editorScroll.addEventListener("scroll", onEditorScroll, { passive: true });
    preview.addEventListener("scroll", onPreviewScroll, { passive: true });
    return () => {
      if (raf) cancelAnimationFrame(raf);
      editorScroll.removeEventListener("scroll", onEditorScroll);
      preview.removeEventListener("scroll", onPreviewScroll);
    };
  }, [mode, editorEpoch]);

  const onRevealLineDoneRef = useRef(onRevealLineDone);
  onRevealLineDoneRef.current = onRevealLineDone;
  const onRevealCursorDoneRef = useRef(onRevealCursorDone);
  onRevealCursorDoneRef.current = onRevealCursorDone;

  useEffect(() => {
    if (revealLine == null || revealLine < 0) return;
    const view = viewRef.current;
    if (!view) return;
    const doc = view.state.doc;
    const lineNo = Math.min(revealLine + 1, doc.lines);
    const line = doc.line(lineNo);
    view.dispatch({
      selection: { anchor: line.from },
      effects: EditorView.scrollIntoView(line.from, { y: "center" }),
    });
    view.focus();
    onRevealLineDoneRef.current?.();
  }, [revealLine, notePath]);

  useEffect(() => {
    if (revealCursor == null || revealCursor < 0) return;
    const view = viewRef.current;
    if (!view) return;
    const pos = Math.max(0, Math.min(revealCursor, view.state.doc.length));
    view.dispatch({
      selection: { anchor: pos },
      effects: EditorView.scrollIntoView(pos, { y: "center" }),
    });
    view.focus();
    onRevealCursorDoneRef.current?.();
  }, [revealCursor, notePath]);

  const onToggleTask = useCallback(
    (taskIndex: number) => {
      onContentChange(toggleTaskAt(contentRef.current, taskIndex));
    },
    [onContentChange],
  );

  const applyDueDate = useCallback((iso: string | null) => {
    const view = viewRef.current;
    if (!view) return;
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    const lineIndex = line.number - 1;
    if (!TASK_LINE_RE.test(line.text)) return;
    const next = setDueOnLine(view.state.doc.toString(), lineIndex, iso);
    if (next === view.state.doc.toString()) return;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: next },
    });
    onContentChangeRef.current(next);
    view.focus();
  }, []);

  const applyWaiting = useCallback((name: string | null) => {
    const view = viewRef.current;
    if (!view) return;
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    const lineIndex = line.number - 1;
    if (!TASK_LINE_RE.test(line.text)) return;
    const next = setWaitingOnLine(view.state.doc.toString(), lineIndex, name);
    if (next === view.state.doc.toString()) return;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: next },
    });
    onContentChangeRef.current(next);
    view.focus();
  }, []);

  const applyDeferDate = useCallback((iso: string | null) => {
    const view = viewRef.current;
    if (!view) return;
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    const lineIndex = line.number - 1;
    if (!TASK_LINE_RE.test(line.text)) return;
    const next = setDeferOnLine(view.state.doc.toString(), lineIndex, iso);
    if (next === view.state.doc.toString()) return;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: next },
    });
    onContentChangeRef.current(next);
    view.focus();
  }, []);

  const applyDueFromPicker = useCallback(
    (datePart: string) => {
      // In context: a due date can notify (#202).
      void ensureNotificationPermission();
      const timePart = dueTimeRef.current?.value?.trim() || null;
      const view = viewRef.current;
      const lineText = view
        ? view.state.doc.lineAt(view.state.selection.main.head).text
        : "";
      const existing = TASK_LINE_RE.test(lineText)
        ? parseRecurrence(lineText)
        : null;
      const iso = composeDueIso(datePart, timePart, existing);
      if (iso) applyDueDate(iso);
    },
    [applyDueDate],
  );

  const applyRecurrence = useCallback((freq: RecurrenceRule | null) => {
    const view = viewRef.current;
    if (!view) return;
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    const lineIndex = line.number - 1;
    if (!TASK_LINE_RE.test(line.text)) return;
    if (!parseDueIso(line.text) && freq) return;
    const next = setRecurrenceOnLine(
      view.state.doc.toString(),
      lineIndex,
      freq,
    );
    if (next === view.state.doc.toString()) return;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: next },
    });
    onContentChangeRef.current(next);
    view.focus();
  }, []);

  const applyEventFromPicker = useCallback((datePart: string) => {
    void ensureNotificationPermission(); // in context (#202)
    const view = viewRef.current;
    if (!view) return;
    const timePart = eventTimeRef.current?.value?.trim() || null;
    const iso = composeDueIso(datePart, timePart);
    if (!iso) return;
    const title = eventTitleRef.current?.value?.trim() || null;
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    const lineIndex = line.number - 1;
    const next = setEventOnLine(
      view.state.doc.toString(),
      lineIndex,
      iso,
      title,
    );
    if (next === view.state.doc.toString()) return;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: next },
    });
    onContentChangeRef.current(next);
    view.focus();
  }, []);

  const applyNaturalDuePhrase = useCallback(
    (phrase: string) => {
      const parsed = parseNaturalDate(phrase);
      if (!parsed) return false;
      if (dueTimeRef.current && parsed.time) {
        dueTimeRef.current.value = parsed.time;
      }
      applyDueFromPicker(parsed.date);
      return true;
    },
    [applyDueFromPicker],
  );

  const applyNaturalEventPhrase = useCallback(
    (phrase: string) => {
      const parsed = parseNaturalDate(phrase);
      if (!parsed) return false;
      if (eventTimeRef.current && parsed.time) {
        eventTimeRef.current.value = parsed.time;
      }
      applyEventFromPicker(parsed.date);
      return true;
    },
    [applyEventFromPicker],
  );

  const insertFocusMarker = useCallback(() => {
    const view = viewRef.current;
    if (!view) return;
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    const next = setFocusOnLine(
      view.state.doc.toString(),
      line.number - 1,
      25,
    );
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: next },
    });
    onContentChangeRef.current(next);
    view.focus();
  }, []);

  /** Cursor line when it is an open GFM task; otherwise null. */
  const focusTaskLineIndex = useCallback((): number | null => {
    const view = viewRef.current;
    if (!view) return null;
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    const match = line.text.match(TASK_LINE_RE);
    if (!match || match[2].toLowerCase() === "x") return null;
    return line.number - 1;
  }, []);

  const formFactor = useFormFactor();
  const phone = formFactor === "phone";
  // Phone toolbar (#198): Read aloud lives in ⋯ until it is playing.
  const [readAloudActive, setReadAloudActive] = useState(
    () => readAloudPlayer.snapshot().playing || readAloudPlayer.snapshot().paused,
  );
  useEffect(
    () => readAloudPlayer.onChange((snap) => setReadAloudActive(snap.playing || snap.paused)),
    [],
  );
  const physicalKeyboard = useCapability("physicalKeyboard");
  const dictationAvailable = useCapability("dictation");
  const showMobileFormatBar =
    formFactor === "phone" && !physicalKeyboard && mode === "edit" && !zen;

  const applyFormat = useCallback((kind: FormatKind) => {
    const view = viewRef.current;
    if (!view) return false;
    const { from, to } = view.state.selection.main;
    const result = applyMarkdownFormat(kind, {
      text: view.state.doc.toString(),
      from,
      to,
    });
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: result.text },
      selection: {
        anchor: result.selection.from,
        head: result.selection.to,
      },
    });
    onContentChangeRef.current(result.text);
    view.focus();
    return true;
  }, []);

  const applyLineEdit = useCallback(
    (edit: (text: string, lineIndex: number) => {
      text: string;
      selection: { from: number; to: number };
    }) => {
      const view = viewRef.current;
      if (!view) return;
      const head = view.state.selection.main.head;
      const lineIndex = view.state.doc.lineAt(head).number - 1;
      const result = edit(view.state.doc.toString(), lineIndex);
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: result.text },
        selection: {
          anchor: result.selection.from,
          head: result.selection.to,
        },
      });
      onContentChangeRef.current(result.text);
      view.focus();
    },
    [],
  );

  // Soft-keyboard inset for the format bar (#140).
  useEffect(() => {
    if (formFactor !== "phone") {
      document.documentElement.style.removeProperty("--keyboard-inset");
      return;
    }
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const inset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      document.documentElement.style.setProperty(
        "--keyboard-inset",
        `${Math.round(inset)}px`,
      );
      const view = viewRef.current;
      if (view && inset > 0) {
        view.dispatch({
          effects: EditorView.scrollIntoView(view.state.selection.main.head, {
            y: "center",
          }),
        });
      }
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
      document.documentElement.style.removeProperty("--keyboard-inset");
    };
  }, [formFactor]);

  // Wiki link / heading / tag completion reads the latest vault data (#105).
  const linkDataRef = useRef<LinkCompletionData>({ notes, index: vaultIndex, currentPath: notePath });
  linkDataRef.current = { notes, index: vaultIndex, currentPath: notePath };
  const applyFormatRef = useRef(applyFormat);
  applyFormatRef.current = applyFormat;
  const slashActionsRef = useRef<{
    applyFormat: (kind: FormatKind) => boolean;
    openAssist: (kind: "summarize" | "grammar") => void;
    openCards: () => void;
    insertSnippet: (s: string, cursorOffset?: number | null) => void;
    insertTemplate: (body: string) => void;
    templates: { id: string; name: string; body: string }[];
  }>({
    applyFormat,
    openAssist: () => {},
    openCards: () => {},
    insertSnippet: () => {},
    insertTemplate: () => {},
    templates: noteTemplates,
  });

  const extensions = useMemo(
    () => [
      markdown(),
      vaultSyntaxHighlighting,
      EditorView.lineWrapping,
      EditorState.tabSize.of(tabWidth),
      indentUnit.of(" ".repeat(Math.max(1, tabWidth))),
      search(),
      highlightSelectionMatches(),
      readAloudHighlight,
      autocompletion({
        override: [
          (ctx) => {
            const match =
              ctx.matchBefore(
                /(^|\s)\/((?:due|event|waiting|defer)(?:\s+[^\n]*)?|[\w-]*)$/i,
              ) ?? ctx.matchBefore(/(^|\s)\/([\w-]*)$/);
            if (!match) return null;
            const slashAt = match.from + match.text.lastIndexOf("/");
            const typedRaw = ctx.state.sliceDoc(slashAt + 1, ctx.pos);
            const typed = typedRaw.toLowerCase();
            const actions = slashActionsRef.current;
            type Opt = {
              label: string;
              detail: string;
              run: () => void;
            };
            const opts: Opt[] = [];
            const dueNl = typedRaw.match(/^due\s+(.+)$/i);
            if (dueNl) {
              const parsed = parseNaturalDate(dueNl[1]);
              if (parsed) {
                const iso = naturalDateToIso(parsed);
                opts.push({
                  label: `/due ${dueNl[1].trim()}`,
                  detail: `→ @due(${iso})`,
                  run: () => actions.insertSnippet(`@due(${iso})`),
                });
              }
            }
            const waitingNl = typedRaw.match(/^waiting\s+(.+)$/i);
            if (waitingNl) {
              const name = waitingNl[1].trim();
              if (name) {
                opts.push({
                  label: `/waiting ${name}`,
                  detail: `→ @waiting(${name})`,
                  run: () => actions.insertSnippet(`@waiting(${name})`),
                });
              }
            }
            const deferNl = typedRaw.match(/^defer\s+(.+)$/i);
            if (deferNl) {
              const parsed = parseNaturalDate(deferNl[1]);
              if (parsed) {
                const iso = naturalDateToIso(parsed);
                opts.push({
                  label: `/defer ${deferNl[1].trim()}`,
                  detail: `→ @defer(${iso})`,
                  run: () => actions.insertSnippet(`@defer(${iso})`),
                });
              }
            }
            const eventNl = typedRaw.match(/^event\s+(.+)$/i);
            if (eventNl) {
              const rest = eventNl[1].trim();
              // Optional trailing title after a recognizable date phrase:
              // try full rest, then progressively drop trailing words.
              let parsed = parseNaturalDate(rest);
              let title = "";
              if (!parsed) {
                const parts = rest.split(/\s+/);
                for (let i = parts.length - 1; i >= 1; i -= 1) {
                  const head = parts.slice(0, i).join(" ");
                  const tryParse = parseNaturalDate(head);
                  if (tryParse) {
                    parsed = tryParse;
                    title = parts.slice(i).join(" ");
                    break;
                  }
                }
              }
              if (parsed) {
                const marker = composeEventMarker(
                  naturalDateToIso(parsed),
                  title || null,
                );
                opts.push({
                  label: `/event ${rest}`,
                  detail: `→ ${marker}`,
                  run: () => actions.insertSnippet(marker),
                });
              }
            }
            opts.push(
              {
                label: "/due",
                detail: "Insert @due",
                run: () =>
                  actions.insertSnippet("@due(YYYY-MM-DD)"),
              },
              {
                label: "/waiting",
                detail: "Insert @waiting",
                run: () =>
                  actions.insertSnippet("@waiting(Name)"),
              },
              {
                label: "/defer",
                detail: "Insert @defer",
                run: () =>
                  actions.insertSnippet("@defer(YYYY-MM-DD)"),
              },
              {
                label: "/event",
                detail: "Insert @event",
                run: () =>
                  actions.insertSnippet("@event(YYYY-MM-DD Title)"),
              },
              {
                label: "/focus",
                detail: "Insert @focus",
                run: () => actions.insertSnippet("@focus(25m)"),
              },
              {
                label: "/table",
                detail: "Insert table",
                run: () => {
                  actions.applyFormat("table");
                },
              },
              {
                label: "/callout",
                detail: "Insert callout",
                run: () => {
                  actions.applyFormat("callout");
                },
              },
              {
                label: "/summarize",
                detail: "Assist summarize",
                run: () => actions.openAssist("summarize"),
              },
              {
                label: "/cards",
                detail: "Assist flashcards",
                run: () => actions.openCards(),
              },
              ...actions.templates.map((tmpl) => ({
                label: `/template-${tmpl.name.replace(/\s+/g, "-")}`,
                detail: tmpl.name,
                run: () => actions.insertTemplate(tmpl.body),
              })),
            );
            const filtered = opts.filter(
              (o) =>
                !typed ||
                o.label.toLowerCase().includes(typed) ||
                o.detail.toLowerCase().includes(typed) ||
                (typed.startsWith("due") && o.label.startsWith("/due")) ||
                (typed.startsWith("event") && o.label.startsWith("/event")),
            );
            return {
              from: slashAt,
              options: filtered.map((o) => ({
                label: o.label,
                detail: o.detail,
                apply: (
                  view: EditorView,
                  _completion: unknown,
                  from: number,
                  to: number,
                ) => {
                  view.dispatch({ changes: { from, to, insert: "" } });
                  o.run();
                },
              })),
            };
          },
          linkCompletionSource(() => linkDataRef.current),
        ],
      }),
      keymap.of([
        ...completionKeymap,
        ...searchKeymap,
        {
          key: "Mod-Enter",
          run: (view) => {
            const line = view.state.doc.lineAt(view.state.selection.main.head);
            const next = toggleTaskAtCursorLine(
              view.state.doc.toString(),
              line.number - 1,
            );
            if (next === view.state.doc.toString()) return false;
            onContentChangeRef.current(next);
            return true;
          },
        },
        {
          key: "Mod-b",
          run: () => applyFormatRef.current("bold"),
        },
        {
          key: "Mod-i",
          run: () => applyFormatRef.current("italic"),
        },
        {
          key: "Mod-k",
          run: () => applyFormatRef.current("link"),
        },
        {
          key: "Mod-Shift-8",
          run: () => applyFormatRef.current("list"),
        },
        {
          // ⌘⇧R is Readable mode; Read aloud uses ⌘⌥R (#87).
          key: "Mod-Alt-r",
          run: () => {
            const view = viewRef.current;
            const sel = view?.state.selection.main;
            const hasSel = sel && sel.from !== sel.to;
            followSpeakRef.current = true;
            void startReadAloud(
              contentRef.current,
              hasSel ? "selection" : "note",
              sel
                ? { from: sel.from, to: hasSel ? sel.to : sel.from }
                : undefined,
            );
            return true;
          },
        },
      ]),
      EditorView.contentAttributes.of({
        spellcheck: spellcheck ? "true" : "false",
      }),
      EditorView.updateListener.of((update) => {
        if (update.selectionSet) {
          const { from, to } = update.state.selection.main;
          setSelection({ from, to });
          selectionRangeRef.current = { from, to };
        }
        if (!zen || !zenTypewriter || mode === "preview") return;
        if (!update.docChanged && !update.selectionSet) return;
        if (
          typeof window !== "undefined" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ) {
          return;
        }
        const head = update.state.selection.main.head;
        update.view.dispatch({
          effects: EditorView.scrollIntoView(head, { y: "center" }),
        });
      }),
      EditorView.domEventHandlers({
        wheel: () => {
          if (readAloudPlayer.snapshot().playing) followSpeakRef.current = false;
          return false;
        },
        touchmove: () => {
          if (readAloudPlayer.snapshot().playing) followSpeakRef.current = false;
          return false;
        },
      }),
      EditorView.theme({
        "&": {
          backgroundColor: "transparent",
          fontSize: `${fontSize}px`,
        },
        ".cm-content": { padding: "1.1rem 1.25rem" },
        "&.cm-focused .cm-cursor": { borderLeftColor: "var(--accent)" },
        ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": {
          background: "var(--accent-soft) !important",
        },
      }),
    ],
    [fontSize, tabWidth, spellcheck, zen, zenTypewriter, mode],
  );

  const exportOpts = () => ({
    notes,
    bodies: corpus ? bodiesFromCorpus(corpus) : undefined,
    corpus: corpus ?? undefined,
    index: vaultIndex ?? undefined,
    tasks,
    events,
  });

  const runExportHtml = async () => {
    setExportBusy(true);
    try {
      await exportNoteAsHtml(noteName, contentRef.current, exportOpts());
    } catch (err) {
      onError?.(err instanceof Error ? err.message : String(err));
    } finally {
      setExportBusy(false);
    }
  };

  const runPrintPdf = async () => {
    setExportBusy(true);
    try {
      await printNoteAsPdf(noteName, contentRef.current, exportOpts());
    } catch (err) {
      onError?.(err instanceof Error ? err.message : String(err));
    } finally {
      setExportBusy(false);
    }
  };

  const runExportDocx = async () => {
    setExportBusy(true);
    try {
      await exportNoteAsDocx(noteName, contentRef.current);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : String(err));
    } finally {
      setExportBusy(false);
    }
  };

  const runExportAudio = async () => {
    if (exportBusy) return;
    setExportBusy(true);
    const signal = { cancelled: false };
    audioExportCancel.current = signal;
    setAudioExportProgress(t("readAloud.exportStarting"));
    try {
      const dest = await exportNoteAsAudio(noteName, contentRef.current, {
        labels: {
          todo: t("readAloud.todo"),
          done: t("readAloud.done"),
          codeSkipped: t("readAloud.codeSkipped"),
          mathSkipped: t("readAloud.mathSkipped"),
          image: t("readAloud.image"),
        },
        signal,
        onProgress: ({ done, total }) => {
          setAudioExportProgress(
            t("readAloud.exportProgress", { done, total }),
          );
        },
      });
      if (dest) {
        onAssistMessage?.(t("readAloud.exportDone", { path: dest }));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === "cancelled") {
        onAssistMessage?.(t("readAloud.exportCancelled"));
      } else if (msg === "empty") {
        onError?.(t("readAloud.empty"));
      } else if (msg === "no-voice" || msg === "sidecar-missing") {
        onOpenReadAloudSettingsRef.current?.();
        onError?.(t("readAloud.needVoice"));
      } else {
        onError?.(msg);
      }
    } finally {
      audioExportCancel.current = null;
      setAudioExportProgress(null);
      setExportBusy(false);
    }
  };

  const insertSnippet = useCallback(
    (
      snippet: string,
      cursorOffset?: number | null,
    ): { from: number; to: number } | null => {
      const view = viewRef.current;
      const caret =
        cursorOffset != null && cursorOffset >= 0
          ? Math.min(cursorOffset, snippet.length)
          : snippet.length;
      if (view) {
        const { from, to } = view.state.selection.main;
        view.dispatch({
          changes: { from, to, insert: snippet },
          selection: { anchor: from + caret },
        });
        return { from, to: from + snippet.length };
      }
      const cur = contentRef.current;
      const from = cur ? cur.length + 2 : 0;
      onContentChange(cur ? `${cur}\n\n${snippet}` : snippet);
      return { from, to: from + snippet.length };
    },
    [onContentChange],
  );

  const replaceRange = useCallback((from: number, to: number, text: string) => {
    const view = viewRef.current;
    if (!view) return;
    const safeFrom = Math.max(0, Math.min(from, view.state.doc.length));
    const safeTo = Math.max(safeFrom, Math.min(to, view.state.doc.length));
    view.dispatch({
      changes: { from: safeFrom, to: safeTo, insert: text },
      selection: { anchor: safeFrom + text.length },
    });
  }, []);

  const insertBelowRange = useCallback((to: number, text: string) => {
    const view = viewRef.current;
    if (!view) {
      insertSnippet(`\n\n${text.trim()}\n`);
      return;
    }
    const pos = Math.max(0, Math.min(to, view.state.doc.length));
    const line = view.state.doc.lineAt(pos);
    const insertAt = line.to;
    const block = `\n\n${text.trim()}\n`;
    view.dispatch({
      changes: { from: insertAt, to: insertAt, insert: block },
      selection: { anchor: insertAt + block.length },
    });
  }, [insertSnippet]);

  const getSelectionText = useCallback(() => {
    const view = viewRef.current;
    if (!view) return "";
    const { from, to } = view.state.selection.main;
    selectionRangeRef.current = { from, to };
    return view.state.doc.sliceString(from, to);
  }, []);

  const replaceSelection = useCallback((text: string) => {
    const view = viewRef.current;
    if (!view) return;
    const range = selectionRangeRef.current ?? view.state.selection.main;
    const { from, to } = range;
    view.dispatch({
      changes: { from, to, insert: text },
      selection: { anchor: from + text.length },
    });
    selectionRangeRef.current = { from, to: from + text.length };
  }, []);

  const insertBelowSelection = useCallback((text: string) => {
    const view = viewRef.current;
    if (!view) return;
    const range = selectionRangeRef.current ?? view.state.selection.main;
    const line = view.state.doc.lineAt(range.to);
    const insertAt = line.to;
    const block = `\n\n${text.trim()}\n`;
    view.dispatch({
      changes: { from: insertAt, to: insertAt, insert: block },
      selection: { anchor: insertAt + block.length },
    });
  }, []);

  const openAssistWithSelection = useCallback(
    (kind: "summarize" | "grammar") => {
      const selected = getSelectionText().trim();
      if (!selected) {
        onError?.(t("assist.needsSelection"));
        return;
      }
      setAssistSeed({ kind, selection: selected });
      setAssistOpen(true);
    },
    [getSelectionText, onError, t],
  );

  /** Flashcards recipe (#112): the selection if there is one, else the note. */
  const openAssistCards = useCallback(
    (recipe?: AssistRecipe) => {
      const selected = getSelectionText().trim();
      setAssistSeed({
        kind: "recipe",
        title: recipe?.title ?? t("assist.recipeFlashcards"),
        prompt: recipe?.prompt ?? CARD_DRAFT_PROMPT,
        body: selected || capRecipeBody(content),
        selectionAction: false,
        cardFronts: collectCardsFromDocs([{ path: notePath, body: content }]).map((c) => c.front),
      });
      setAssistOpen(true);
    },
    [content, getSelectionText, notePath, t],
  );

  const appendFlashcards = useCallback(
    (cards: CardDraft[]) => {
      const view = viewRef.current;
      if (!view) return;
      const doc = view.state.doc.toString();
      const next = appendCardsToNote(doc, cards, t("assist.cardsHeading"));
      if (next === doc) return;
      view.dispatch({ changes: { from: 0, to: doc.length, insert: next } });
      onContentChangeRef.current(next);
    },
    [t],
  );

  const openAssistRecipe = useCallback(
    (recipe: AssistRecipe) => {
      if (recipe.id === FLASHCARDS_RECIPE_ID) {
        openAssistCards(recipe);
        return;
      }
      if (recipe.mode === "selection") {
        const selected = getSelectionText().trim();
        if (!selected) {
          onError?.(t("assist.needsSelection"));
          return;
        }
        setAssistSeed({
          kind: "recipe",
          title: recipe.title,
          prompt: recipe.prompt,
          body: selected,
          selectionAction: true,
        });
        setAssistOpen(true);
        return;
      }
      setAssistSeed({
        kind: "recipe",
        title: recipe.title,
        prompt: recipe.prompt,
        body: capRecipeBody(content),
        selectionAction: false,
        heavy: recipe.heavy || undefined,
      });
      setAssistOpen(true);
    },
    [content, getSelectionText, onError, openAssistCards, t],
  );

  useEffect(() => {
    void stopReadAloud();
    followSpeakRef.current = true;
  }, [notePath]);

  useEffect(() => {
    return () => {
      void stopReadAloud();
    };
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    if (!speakRange) followSpeakRef.current = true;
    view.dispatch({
      effects: [
        setReadAloudRange.of(
          speakRange ? { from: speakRange.from, to: speakRange.to } : null,
        ),
        ...(speakRange && followSpeakRef.current
          ? [EditorView.scrollIntoView(speakRange.from, { y: "nearest" })]
          : []),
      ],
    });
  }, [speakRange, editorEpoch]);

  const insertTemplate = useCallback(
    (body: string) => {
      void (async () => {
        const { renderTemplate } = await import("../templates/render");
        const view = viewRef.current;
        const sel = view
          ? view.state.sliceDoc(
              view.state.selection.main.from,
              view.state.selection.main.to,
            )
          : "";
        let clipboard = "";
        try {
          clipboard = await navigator.clipboard.readText();
        } catch {
          /* ignore */
        }
        const title =
          noteName?.replace(/\.md$/i, "") ||
          notePath
            ?.replace(/\\/g, "/")
            .split("/")
            .pop()
            ?.replace(/\.md$/i, "") ||
          "Title";
        const rendered = renderTemplate(body, {
          title,
          date: new Date(),
          now: new Date(),
          clipboard,
          selection: sel,
        });
        insertSnippet(rendered.text, rendered.cursorOffset);
      })();
    },
    [insertSnippet, noteName, notePath],
  );

  slashActionsRef.current = {
    applyFormat,
    openAssist: openAssistWithSelection,
    openCards: () => openAssistCards(),
    insertSnippet,
    insertTemplate,
    templates: noteTemplates,
  };

  useEffect(() => {
    if (assistOpenRequest > 0) {
      setAssistOpen(true);
    }
  }, [assistOpenRequest]);

  const focusEditorSoon = useCallback(() => {
    const focusEditor = () => {
      viewRef.current?.focus();
    };
    requestAnimationFrame(() => {
      focusEditor();
      window.setTimeout(focusEditor, 50);
    });
  }, []);

  const startOsDictate = useCallback(() => {
    void stopReadAloud();
    if (mode === "preview") {
      onViewModeChange("edit");
    }
    const hint = osDictationHint();
    setDictateHint(hint);
    if (dictateHintTimer.current != null) {
      window.clearTimeout(dictateHintTimer.current);
    }
    dictateHintTimer.current = window.setTimeout(() => {
      setDictateHint(null);
      dictateHintTimer.current = null;
    }, 6000);

    focusEditorSoon();

    if (currentPlatform() === "windows") {
      void startOsDictation();
    }
  }, [focusEditorSoon, mode, onViewModeChange]);

  const startOnDeviceDictate = useCallback(() => {
    void stopReadAloud();
    if (mode === "preview") {
      onViewModeChange("edit");
    }
    if (dictateHintTimer.current != null) {
      window.clearTimeout(dictateHintTimer.current);
      dictateHintTimer.current = null;
    }
    setDictateHint(null);
    focusEditorSoon();
    void startLocalRecording();
  }, [focusEditorSoon, mode, onViewModeChange, startLocalRecording]);

  const stopOnDeviceDictate = useCallback(async () => {
    const text = await stopAndTranscribe();
    if (text) {
      const insert = text.endsWith(" ") || text.endsWith("\n") ? text : `${text} `;
      const range = insertSnippet(insert);
      if (range) {
        setVoiceInsert({
          transcript: text.trim(),
          from: range.from,
          to: range.to,
        });
        setVoiceProposal(null);
      }
      focusEditorSoon();
    }
  }, [focusEditorSoon, insertSnippet, stopAndTranscribe]);

  const runVoiceExtract = useCallback(async () => {
    if (!voiceInsert?.transcript.trim()) return;
    setVoiceExtractBusy(true);
    try {
      const cfg = await getAppConfig().catch(() => null);
      const proposal = await extractVoiceStructure(voiceInsert.transcript, {
        uiLocale: i18n.language,
        sttLanguage: cfg?.sttLanguage,
      });
      setVoiceProposal(proposal);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === "invalid_json" || msg === "empty_reply") {
        onError?.(t("dictation.extractParseFailed"));
      } else if (msg.includes("not ready") || msg.includes("missing") || msg.includes("model")) {
        onError?.(t("dictation.extractModelMissing"));
      } else {
        onError?.(msg || t("dictation.extractFailed"));
      }
    } finally {
      setVoiceExtractBusy(false);
    }
  }, [i18n.language, onError, t, voiceInsert]);

  const clearVoiceExtract = useCallback(() => {
    setVoiceProposal(null);
    setVoiceInsert(null);
  }, []);

  /** Hold ⌘L / Ctrl+L: push-to-talk note dictation. */
  useEffect(() => {
    const inBlockedField = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      if (el.closest(".cm-editor")) return false;
      const tag = el.tagName;
      return (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        el.isContentEditable
      );
    };

    const onDown = (e: KeyboardEvent) => {
      if (!holdDictateEnabled) return;
      if (!modKey(e) || e.shiftKey || e.altKey) return;
      if (e.key.toLowerCase() !== "l") return;
      if (e.repeat) return;
      if (inBlockedField(e.target)) return;
      if (dictateBusy && !dictateRecording) return;
      e.preventDefault();
      e.stopPropagation();
      dictatePttHeld.current = true;
      if (!dictateRecording) startOnDeviceDictate();
    };

    const onUp = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "l" && e.key !== "Meta" && e.key !== "Control") {
        return;
      }
      if (!dictatePttHeld.current) return;
      if (e.key.toLowerCase() === "l" || e.key === "Meta" || e.key === "Control") {
        dictatePttHeld.current = false;
        if (dictateRecording) void stopOnDeviceDictate();
      }
    };

    const onBlur = () => {
      if (!dictatePttHeld.current) return;
      dictatePttHeld.current = false;
      if (dictateRecording) void stopOnDeviceDictate();
    };

    window.addEventListener("keydown", onDown, true);
    window.addEventListener("keyup", onUp, true);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onDown, true);
      window.removeEventListener("keyup", onUp, true);
      window.removeEventListener("blur", onBlur);
    };
  }, [
    holdDictateEnabled,
    dictateBusy,
    dictateRecording,
    startOnDeviceDictate,
    stopOnDeviceDictate,
  ]);

  useEffect(() => {
    return () => {
      if (dictateHintTimer.current != null) {
        window.clearTimeout(dictateHintTimer.current);
      }
    };
  }, []);

  const insertCanvas = useCallback(() => {
    if (!hasCanvasFence(contentRef.current)) {
      insertSnippet(canvasFenceStub());
    }
    onOpenBoard?.();
  }, [insertSnippet, onOpenBoard]);

  const insertCard = useCallback(() => {
    insertSnippet(cardFenceStub());
  }, [insertSnippet]);

  const insertScript = useCallback(
    (kind: ScriptKind) => {
      insertSnippet(scriptStub(kind));
    },
    [insertSnippet],
  );

  const encryptSelection = useCallback(async () => {
    const view = viewRef.current;
    if (!view) return;
    const { from, to } = view.state.selection.main;
    const selected = view.state.doc.sliceString(from, to).trim();
    const body =
      selected ||
      (await prompt(t("lock.encryptPromptBody"), t("lock.defaultSecret"))) ||
      "";
    if (!body.trim()) return;
    const pass = await prompt(t("lock.passphrasePrompt"), "");
    if (!pass) return;
    const pass2 = await prompt(t("lock.passphraseConfirm"), "");
    if (pass2 !== pass) {
      onError?.(t("lock.passphraseMismatch"));
      return;
    }
    try {
      const { encryptLockBlock } = await import("../crypto/tmnLock");
      const fence = await encryptLockBlock(body.trim(), pass);
      const insert = from === to ? `\n${fence}\n` : fence;
      const next =
        view.state.doc.sliceString(0, from) +
        insert +
        view.state.doc.sliceString(to);
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: next },
        selection: {
          anchor: from + insert.length,
          head: from + insert.length,
        },
      });
      onContentChangeRef.current(next);
      view.focus();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : String(err));
    }
  }, [onError, prompt, t]);

  const insertVideoUrl = useCallback(async () => {
    const raw =
      (await prompt(t("media.embedVideoPrompt"), "https://"))?.trim() || "";
    if (!raw) return;
    if (!remoteVideoEmbed(raw)) {
      onError?.(t("media.embedVideoUnsupported"));
      return;
    }
    insertSnippet(markdownForRemoteVideoUrl(raw));
  }, [insertSnippet, onError, prompt, t]);

  const insertMediaFile = useCallback(
    async (file: File) => {
      try {
        const { markdown } = await importMediaFile(file);
        insertSnippet(markdown);
        onSaved();
        onMediaSaved?.();
      } catch (err) {
        onError?.(err instanceof Error ? err.message : String(err));
      }
    },
    [insertSnippet, onError, onMediaSaved, onSaved],
  );

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (mode === "preview") return;
      const view = viewRef.current;
      if (!view?.hasFocus) return;
      const items = event.clipboardData?.items;
      if (!items) return;

      const files: File[] = [];
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (
          !item.type.startsWith("image/") &&
          !item.type.startsWith("video/")
        ) {
          continue;
        }
        const file = item.getAsFile();
        if (file) files.push(file);
      }
      if (files.length > 0) {
        event.preventDefault();
        void (async () => {
          for (const file of files) {
            await insertMediaFile(file);
          }
        })();
        return;
      }

      const text = event.clipboardData?.getData("text/plain")?.trim() ?? "";
      if (text && isRemoteVideoUrl(text)) {
        event.preventDefault();
        insertSnippet(markdownForRemoteVideoUrl(text));
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [insertMediaFile, insertSnippet, mode]);

  const onDrop = async (event: React.DragEvent) => {
    event.preventDefault();
    if (mode === "preview") return;
    const files = Array.from(event.dataTransfer.files).filter(isEditorDropFile);
    for (const file of files) {
      await insertMediaFile(file);
    }
  };

  const status = saving
    ? t("common.saving")
    : dirty
      ? t("common.unsaved")
      : t("common.saved");
  const statusKind = saving ? "saving" : dirty ? "dirty" : "saved";
  const formatDisabled = mode === "preview";

  useEffect(() => {
    if ((!zen || !onZenChange) && (!readable || !onReadableChange)) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (e.defaultPrevented) return;
      if (historyOpen || assistOpen || audioCaptureOpen) return;
      if (
        document.querySelector(
          // An open toolbar menu handles its own Escape first (#66).
          ".palette-overlay, .audio-capture-overlay, .app-dialog-panel, .menu-popover",
        )
      ) {
        return;
      }
      if (zen && onZenChange) {
        e.preventDefault();
        e.stopPropagation();
        onZenChange(false);
        return;
      }
      if (readable && onReadableChange) {
        e.preventDefault();
        e.stopPropagation();
        onReadableChange(false);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [
    zen,
    onZenChange,
    readable,
    onReadableChange,
    historyOpen,
    assistOpen,
    audioCaptureOpen,
  ]);

  const assistMenuItems: ToolbarMenuItem[] = [
    {
      id: "assist-open",
      label: t("assist.open"),
      onSelect: () => {
        setAssistSeed(null);
        setAssistOpen(true);
      },
    },
    {
      id: "assist-summarize",
      label: t("assist.summarize"),
      disabled: formatDisabled,
      onSelect: () => openAssistWithSelection("summarize"),
    },
    {
      id: "assist-grammar",
      label: t("assist.grammar"),
      disabled: formatDisabled,
      onSelect: () => openAssistWithSelection("grammar"),
    },
    ...assistRecipes.map((recipe) => ({
      id: `assist-recipe-${recipe.id}`,
      label: recipe.title,
      disabled: recipe.mode === "selection" && formatDisabled,
      onSelect: () => openAssistRecipe(recipe),
    })),
  ];

  const insertMenuItems: ToolbarMenuItem[] = [
    {
      id: "event",
      label: t("editor.eventEllipsis"),
      disabled: formatDisabled,
      onSelect: () =>
        eventInputRef.current?.showPicker?.() ??
        eventInputRef.current?.click(),
    },
    {
      id: "focus-marker",
      label: t("editor.focusMarker"),
      disabled: formatDisabled,
      onSelect: insertFocusMarker,
    },
    ...(onStartFocus
      ? [
          {
            id: "start-focus",
            label: t("focus.start25"),
            onSelect: () =>
              onStartFocus(25 * 60_000, {
                lineIndex: focusTaskLineIndex(),
              }),
          },
        ]
      : []),
    {
      id: "canvas",
      label: t("canvas.insertBoard"),
      onSelect: insertCanvas,
    },
    {
      id: "embed-video",
      label: t("media.embedVideo"),
      disabled: formatDisabled,
      onSelect: () => void insertVideoUrl(),
    },
    {
      id: "encrypt",
      label: t("lock.encryptSelection"),
      disabled: formatDisabled,
      onSelect: () => void encryptSelection(),
    },
    {
      id: "flashcard",
      label: t("cards.insert"),
      onSelect: insertCard,
    },
    {
      id: "script",
      label: t("editor.scriptBlock"),
      onSelect: () => insertScript("tmn-script"),
    },
    {
      id: "three",
      label: t("editor.threeBlock"),
      onSelect: () => insertScript("tmn-three"),
    },
    {
      id: "audio-note",
      label: t("dictation.audioNote"),
      onSelect: () => setAudioCaptureOpen(true),
    },
    {
      id: "record-meeting",
      label: t("meeting.recordMenu"),
      onSelect: () => setMeetingCaptureOpen(true),
    },
    {
      id: "dictate-local",
      label: dictateRecording
        ? t("dictation.stopDictate")
        : t("dictation.dictate"),
      disabled:
        dictatePhase === "downloading" ||
        dictatePhase === "transcribing",
      onSelect: () => {
        if (dictateRecording) {
          void stopOnDeviceDictate();
        } else {
          startOnDeviceDictate();
        }
      },
    },
    {
      id: "dictate-os",
      label: t("dictation.systemDictation"),
      disabled: dictateBusy,
      onSelect: startOsDictate,
    },
  ];

  const noteMenuItems: ToolbarMenuItem[] = [
    { id: "rename", label: t("common.rename"), onSelect: onRename },
    { id: "duplicate", label: t("common.duplicate"), onSelect: onDuplicate },
    { id: "reveal", label: revealLabel, onSelect: onReveal },
    ...(isInboxNote && onFileInbox
      ? (
          [
            ["file-daily", "inbox.fileToDaily", "daily"],
            ["file-folder", "inbox.fileToFolder", "folder"],
            ["file-note", "inbox.fileToNote", "note"],
          ] as const
        ).map(([id, labelKey, target]) => ({
          id,
          label: t(labelKey),
          onSelect: () => {
            const view = viewRef.current;
            const main = view?.state.selection.main;
            const selection =
              view && main && !main.empty
                ? view.state.sliceDoc(main.from, main.to)
                : "";
            const cursorOffset = main?.head ?? 0;
            onFileInbox(target, { selection, cursorOffset });
          },
        }))
      : []),
    ...(onTogglePin
      ? [
          {
            id: "pin",
            label: pinned ? t("notes.unpin") : t("notes.pin"),
            onSelect: onTogglePin,
          },
        ]
      : []),
    {
      id: "history",
      label: t("history.open"),
      onSelect: () => setHistoryOpen(true),
    },
    ...(onOpenBoard && hasCanvasFence(content)
      ? [
          {
            id: "open-board",
            label: t("canvas.openBoard"),
            onSelect: onOpenBoard,
          },
        ]
      : []),
    {
      id: "html",
      label: t("editor.exportHtml"),
      disabled: exportBusy,
      onSelect: () => void runExportHtml(),
    },
    {
      id: "pdf",
      label: t("editor.exportPdf"),
      disabled: exportBusy,
      onSelect: () => void runPrintPdf(),
    },
    {
      id: "docx",
      label: t("editor.exportDocx"),
      disabled: exportBusy,
      onSelect: () => void runExportDocx(),
    },
    {
      id: "audio",
      label: t("readAloud.exportAudio"),
      disabled: exportBusy,
      onSelect: () => void runExportAudio(),
    },
    {
      id: "delete",
      label: t("common.delete"),
      danger: true,
      onSelect: onDelete,
    },
  ];

  // Phone (#198): Back, Edit/Preview and Format stay; the rest is one ⋯ menu.
  // Phones have no keyboard, so drop "(⌘⇧R)"-style shortcut hints.
  const noShortcut = (label: string) =>
    label.replace(/\s*\([^()]*[⌘⌥⇧⌃][^()]*\)\s*$/u, "");
  const phoneMoreItems: ToolbarMenuItem[] = [
    ...(readAloudActive
      ? []
      : [
          {
            id: "read-aloud",
            label: t("readAloud.readNote"),
            group: t("editor.groupView"),
            onSelect: () => {
              followSpeakRef.current = true;
              void startReadAloud(contentRef.current, "note");
            },
          },
        ]),
    ...(onReadableChange
      ? [
          {
            id: "readable",
            label: noShortcut(t("editor.readableMode")),
            group: t("editor.groupView"),
            onSelect: () => onReadableChange(!readable),
          },
        ]
      : []),
    ...(onZenChange
      ? [
          {
            id: "zen",
            label: noShortcut(t("editor.zenMode")),
            group: t("editor.groupView"),
            onSelect: () => onZenChange(!zen),
          },
        ]
      : []),
    {
      id: "outline",
      label: t("editor.toggleOutline"),
      group: t("editor.groupView"),
      onSelect: () => setOutlineOpen((open) => !open),
    },
    {
      id: "backlinks",
      label:
        backlinks.length > 0
          ? t("editor.backlinksCount", { count: backlinks.length })
          : t("editor.backlinks"),
      group: t("editor.groupView"),
      onSelect: () => setBacklinksOpen((open) => !open),
    },
    ...(pdfPath
      ? [
          {
            id: "pdf-toggle",
            label: t("pdf.toggle"),
            group: t("editor.groupView"),
            onSelect: () => setPdfOpen((open) => !open),
          },
        ]
      : []),
    ...assistMenuItems.map((item) => ({ ...item, group: t("assist.menu") })),
    ...insertMenuItems.map((item) => ({ ...item, group: t("common.insert") })),
    ...noteMenuItems.map((item) => ({ ...item, group: t("common.note") })),
  ];

  return (
    <div
      className="editor-pane"
      data-readable={readable ? "true" : undefined}
      data-zen={zen ? "true" : undefined}
      data-mobile-format={showMobileFormatBar ? "true" : undefined}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
    >
      <div className="editor-toolbar">
        <div className="editor-toolbar-left">
          {onBack ? (
            <button
              type="button"
              className="btn btn-ghost btn-icon mobile-back-btn"
              title={t("common.backToNotes")}
              aria-label={t("common.backToNotes")}
              onClick={onBack}
            >
              <ArrowLeft size={18} strokeWidth={1.75} aria-hidden className="rtl-flip" />
            </button>
          ) : null}
          <div className="editor-title-stack">
            <div className="editor-title">{noteName}</div>
            {onSelectFolder && (
              <nav
                className="editor-breadcrumb"
                aria-label={t("editor.breadcrumb")}
              >
                {breadcrumbSegments(notePath).map((seg, i) => {
                  const label =
                    seg.kind === "vault"
                      ? t("editor.breadcrumbVault")
                      : seg.label;
                  return (
                    <span
                      key={`${seg.kind}:${seg.folderPath ?? seg.label}:${i}`}
                      className="editor-breadcrumb-item">
                      {i > 0 && (
                        <span className="editor-breadcrumb-sep" aria-hidden>
                          /
                        </span>
                      )}
                      {seg.kind === "note" ? (
                        <span className="editor-breadcrumb-current">
                          {label}
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="editor-breadcrumb-link"
                          onClick={() => onSelectFolder(seg.folderPath)}
                        >
                          {label}
                        </button>
                      )}
                    </span>
                  );
                })}
              </nav>
            )}
          </div>
        </div>
        <div className="editor-toolbar-right">
          <span
            className={`save-status-pill save-status-pill--${statusKind}`}
            role="status"
            aria-live="polite">
            <span className="save-status-dot" aria-hidden />
            <span className="save-status-label">{status}</span>
          </span>
          {!phone || readAloudActive ? (
            <ReadAloudBar
              markdown={content}
              selection={selection}
              onStart={() => {
                followSpeakRef.current = true;
              }}
              onNeedVoice={() => {
                onOpenReadAloudSettingsRef.current?.();
                onError?.(t("readAloud.needVoice"));
              }}
              onError={onError}
            />
          ) : null}
          <div className="segmented" role="group" aria-label={t("editor.editorView")}>
            <button
              type="button"
              className={`segmented-icon${mode === "edit" ? " active" : ""}`}
              title={t("common.edit")}
              aria-label={t("common.edit")}
              aria-pressed={mode === "edit"}
              onClick={() => onViewModeChange("edit")}
            >
              <SquarePen aria-hidden />
            </button>
            {allowSplit ? (
              <button
                type="button"
                className={`segmented-icon${mode === "split" ? " active" : ""}`}
                title={t("editor.split")}
                aria-label={t("editor.split")}
                aria-pressed={mode === "split"}
                onClick={() => onViewModeChange("split")}
              >
                <Columns2 aria-hidden />
              </button>
            ) : null}
            <button
              type="button"
              className={`segmented-icon${mode === "preview" ? " active" : ""}`}
              title={t("common.preview")}
              aria-label={t("common.preview")}
              aria-pressed={mode === "preview"}
              onClick={() => onViewModeChange("preview")}
            >
              <Eye aria-hidden />
            </button>
          </div>
          {!phone && onReadableChange && (
            <IconBtn
              icon={BookOpen}
              className="readable-toggle"
              title={t("editor.readableMode")}
              active={readable}
              aria-pressed={readable}
              onClick={() => onReadableChange(!readable)}
            />
          )}
          {!phone && onZenChange && (
            <IconBtn
              icon={Focus}
              className="zen-toggle"
              title={t("editor.zenMode")}
              active={zen}
              aria-pressed={zen}
              onClick={() => onZenChange(!zen)}
            />
          )}
          {!phone && zen && onZenTypewriterChange && (
            <IconBtn
              icon={AlignVerticalJustifyCenter}
              className="zen-typewriter-toggle"
              title={t("editor.zenTypewriter")}
              active={zenTypewriter}
              aria-pressed={zenTypewriter}
              onClick={() => onZenTypewriterChange(!zenTypewriter)}
            />
          )}
          <div className="editor-toolbar-extras">
          <input
            ref={dueInputRef}
            type="date"
            className="due-date-input"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              const v = e.target.value;
              if (v) applyDueFromPicker(v);
              e.target.value = "";
            }}
          />
          <input
            ref={eventInputRef}
            type="date"
            className="due-date-input"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              const v = e.target.value;
              if (v) applyEventFromPicker(v);
              e.target.value = "";
            }}
          />
          <ToolbarMenu
            label={t("common.format")}
            icon={Type}
            title={t("editor.formatDue")}
            panel={
              <div className="format-menu-panel">
                <div className="format-menu-row">
                  <button
                    type="button"
                    className="btn btn-ghost btn-format"
                    title={t("editor.bold")}
                    disabled={formatDisabled}
                    onClick={() => applyFormat("bold")}
                  >
                    <strong>B</strong>
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-format"
                    title={t("editor.italic")}
                    disabled={formatDisabled}
                    onClick={() => applyFormat("italic")}
                  >
                    <em>I</em>
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-format"
                    title={t("editor.linkInEditor")}
                    aria-label={t("editor.link")}
                    disabled={formatDisabled}
                    onClick={() => applyFormat("link")}
                  >
                    <Link2 size={14} strokeWidth={1.75} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-format"
                    title={t("editor.bulletList")}
                    aria-label={t("editor.bulletList")}
                    disabled={formatDisabled}
                    onClick={() => applyFormat("list")}
                  >
                    <List size={14} strokeWidth={1.75} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-format"
                    title={t("editor.insertTable")}
                    aria-label={t("editor.insertTable")}
                    disabled={formatDisabled}
                    onClick={() => applyFormat("table")}
                  >
                    <Table2 size={14} strokeWidth={1.75} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-format"
                    title={t("editor.alignTable")}
                    aria-label={t("editor.alignTable")}
                    disabled={formatDisabled}
                    onClick={() => applyFormat("alignTable")}
                  >
                    <Columns2 size={14} strokeWidth={1.75} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-format"
                    title={t("editor.insertCallout")}
                    aria-label={t("editor.insertCallout")}
                    disabled={formatDisabled}
                    onClick={() => applyFormat("callout")}
                  >
                    <MessageSquareText size={14} strokeWidth={1.75} aria-hidden />
                  </button>
                </div>
                <div className="format-menu-row">
                  <button
                    type="button"
                    className="btn btn-ghost btn-format"
                    title={t("editor.setDue")}
                    aria-label={t("editor.setDueDate")}
                    disabled={formatDisabled}
                    onClick={() =>
                      dueInputRef.current?.showPicker?.() ??
                      dueInputRef.current?.click()
                    }
                  >
                    <CalendarClock size={14} strokeWidth={1.75} aria-hidden />
                  </button>
                  <input
                    ref={dueTimeRef}
                    type="time"
                    className="due-time-input"
                    title={t("editor.optionalDueTime")}
                    disabled={formatDisabled}
                    aria-label={t("editor.optionalDueTimeShort")}
                  />
                  <select
                    className="due-repeat-select"
                    title={t("common.repeat")}
                    aria-label={t("common.repeat")}
                    disabled={formatDisabled}
                    defaultValue=""
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v === "none" || v === "") {
                        applyRecurrence(null);
                      } else {
                        applyRecurrence(parseRecurrenceToken(v));
                      }
                      e.target.value = "";
                    }}
                  >
                    <option value="" disabled>
                      {t("common.repeat")}
                    </option>
                    <option value="none">{t("editor.repeatNone")}</option>
                    <option value="day">{t("common.daily")}</option>
                    <option value="week">{t("common.weekly")}</option>
                    <option value="month">{t("common.monthly")}</option>
                    <option value="year">{t("editor.repeatYearly")}</option>
                    <option value="weekday">{t("editor.repeatWeekday")}</option>
                    <option value="2week">{t("editor.repeat2Week")}</option>
                    <option value="3month">{t("editor.repeat3Month")}</option>
                  </select>
                </div>
                <div className="format-menu-row">
                  <input
                    type="text"
                    className="event-title-input tmn-flex-1 tmn-min-w-10"
                    placeholder={t("editor.nlWhenDue")}
                    title={t("editor.nlWhenDueHelp")}
                    disabled={formatDisabled}
                    aria-label={t("editor.nlWhenDue")}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return;
                      e.preventDefault();
                      const el = e.currentTarget;
                      if (applyNaturalDuePhrase(el.value)) el.value = "";
                    }}
                    onBlur={(e) => {
                      const v = e.currentTarget.value.trim();
                      if (!v) return;
                      if (applyNaturalDuePhrase(v)) e.currentTarget.value = "";
                    }}
                  />
                </div>
                <div className="format-menu-row">
                  <input
                    type="text"
                    className="event-title-input tmn-flex-1 tmn-min-w-8"
                    placeholder={t("editor.waitingFor")}
                    title={t("editor.waitingForHelp")}
                    disabled={formatDisabled}
                    aria-label={t("editor.waitingFor")}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return;
                      e.preventDefault();
                      const el = e.currentTarget;
                      const name = el.value.trim();
                      if (!name) return;
                      applyWaiting(name);
                      el.value = "";
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-ghost btn-format"
                    title={t("editor.clearWaiting")}
                    aria-label={t("editor.clearWaiting")}
                    disabled={formatDisabled}
                    onClick={() => applyWaiting(null)}
                  >
                    ×
                  </button>
                  <input
                    type="date"
                    className="due-time-input"
                    title={t("editor.setDefer")}
                    disabled={formatDisabled}
                    aria-label={t("editor.setDefer")}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (!v) return;
                      applyDeferDate(v);
                      e.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-ghost btn-format"
                    title={t("editor.clearDefer")}
                    aria-label={t("editor.clearDefer")}
                    disabled={formatDisabled}
                    onClick={() => applyDeferDate(null)}
                  >
                    ×
                  </button>
                </div>
                <div className="format-menu-row">
                  <button
                    type="button"
                    className="btn btn-ghost btn-format"
                    title={t("editor.setEvent")}
                    aria-label={t("editor.setEvent")}
                    disabled={formatDisabled}
                    onClick={() =>
                      eventInputRef.current?.showPicker?.() ??
                      eventInputRef.current?.click()
                    }
                  >
                    <CalendarDays size={14} strokeWidth={1.75} aria-hidden />
                  </button>
                  <input
                    ref={eventTimeRef}
                    type="time"
                    className="due-time-input"
                    title={t("editor.optionalEventTime")}
                    disabled={formatDisabled}
                    aria-label={t("editor.optionalEventTime")}
                  />
                  <input
                    ref={eventTitleRef}
                    type="text"
                    className="event-title-input"
                    placeholder={t("common.title")}
                    title={t("editor.optionalEventTitle")}
                    disabled={formatDisabled}
                    aria-label={t("editor.optionalEventTitle")}
                  />
                </div>
                <div className="format-menu-row">
                  <input
                    type="text"
                    className="event-title-input tmn-flex-1 tmn-min-w-10"
                    placeholder={t("editor.nlWhenEvent")}
                    title={t("editor.nlWhenEventHelp")}
                    disabled={formatDisabled}
                    aria-label={t("editor.nlWhenEvent")}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return;
                      e.preventDefault();
                      const el = e.currentTarget;
                      if (applyNaturalEventPhrase(el.value)) el.value = "";
                    }}
                    onBlur={(e) => {
                      const v = e.currentTarget.value.trim();
                      if (!v) return;
                      if (applyNaturalEventPhrase(v)) e.currentTarget.value = "";
                    }}
                  />
                </div>
                <div className="format-menu-row">
                  <button
                    type="button"
                    className="btn btn-ghost btn-format"
                    title={t("readAloud.readSelection")}
                    aria-label={t("readAloud.readSelection")}
                    disabled={formatDisabled}
                    onClick={() => {
                      followSpeakRef.current = true;
                      const sel =
                        selection && selection.from !== selection.to
                          ? selection
                          : null;
                      void startReadAloud(
                        content,
                        sel ? "selection" : "fromCursor",
                        sel ??
                          (selection
                            ? { from: selection.from, to: selection.from }
                            : undefined),
                      );
                    }}
                  >
                    <Volume2 size={14} strokeWidth={1.75} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-format"
                    title={t("readAloud.readFromCursor")}
                    aria-label={t("readAloud.readFromCursor")}
                    disabled={formatDisabled}
                    onClick={() => {
                      followSpeakRef.current = true;
                      void startReadAloud(
                        content,
                        "fromCursor",
                        selection
                          ? { from: selection.from, to: selection.from }
                          : undefined,
                      );
                    }}
                  >
                    {t("readAloud.readFromCursor")}
                  </button>
                </div>
              </div>
            }
          />
          {phone ? (
            <ToolbarMenu
              label={t("common.more")}
              icon={MoreHorizontal}
              className="editor-more"
              items={phoneMoreItems}
            />
          ) : (
            <>
              <ToolbarMenu
                label={t("assist.menu")}
                icon={Sparkles}
                title={t("assist.menuTitle")}
                items={assistMenuItems}
              />
              <IconBtn
                icon={ListTree}
                title={t("editor.toggleOutline")}
                active={outlineOpen}
                aria-pressed={outlineOpen}
                onClick={() => setOutlineOpen((open) => !open)}
              />
              <IconBtn
                icon={Link2}
                title={
                  backlinks.length > 0
                    ? t("editor.backlinksCount", { count: backlinks.length })
                    : t("editor.backlinks")
                }
                active={backlinksOpen}
                aria-pressed={backlinksOpen}
                onClick={() => setBacklinksOpen((open) => !open)}
              />
              {pdfPath && (
                <IconBtn
                  icon={FileType2}
                  title={t("pdf.toggle")}
                  active={pdfOpen}
                  aria-pressed={pdfOpen}
                  onClick={() => setPdfOpen((open) => !open)}
                />
              )}
              <IconBtn
                icon={Sparkles}
                title={t("assist.open")}
                active={assistOpen}
                aria-pressed={assistOpen}
                onClick={() =>
                  setAssistOpen((open) => {
                    if (open) setAssistSeed(null);
                    return !open;
                  })
                }
              />
              <ToolbarMenu
                label={t("common.insert")}
                icon={Plus}
                title={t("common.insert")}
                items={insertMenuItems}
              />
              <ToolbarMenu
                label={t("common.note")}
                icon={FilePen}
                title={t("editor.noteActions")}
                items={noteMenuItems}
              />
            </>
          )}
          </div>
        </div>
      </div>

      {audioExportProgress && (
        <div className="dictate-hint" role="status" aria-live="polite">
          <span className="dictate-hint-text">{audioExportProgress}</span>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              if (audioExportCancel.current) {
                audioExportCancel.current.cancelled = true;
              }
            }}
          >
            {t("common.cancel")}
          </button>
        </div>
      )}

      {(dictatePhase !== "idle" || dictateHint || voiceInsert) && (
        <div
          className={`dictate-hint${dictatePhase === "error" ? " error" : ""}${dictateRecording ? " recording" : ""}`}
          role="status">
          {dictateRecording ? (
            <div className="dictate-hint-live">
              <LiveListenHud
                graphRef={dictateGraphRef}
                level={dictateLevel}
                active={dictateRecording}
                transcript={dictateLive}
                pending={dictateLivePending}
                status={dictateStatus}
              />
              <button
                type="button"
                className="btn btn-ghost dictate-stop"
                onClick={() => void stopOnDeviceDictate()}
              >
                {t("common.stop")}
              </button>
            </div>
          ) : (
            <>
              {(dictatePhase !== "idle" || dictateHint) && (
                <span className="dictate-hint-text">
                  {dictatePhase === "error"
                    ? dictateError
                    : dictateStatus
                      ? dictateStatus
                      : dictateHint}
                </span>
              )}
              {(dictatePhase === "downloading" ||
                dictatePhase === "transcribing") && (
                <span className="dictate-hint-busy" aria-hidden>
                  …
                </span>
              )}
              {dictatePhase === "error" && (
                <button
                  type="button"
                  className="btn btn-ghost dictate-stop"
                  onClick={() => cancelDictation()}
                >
                  {t("common.dismiss")}
                </button>
              )}
              {voiceInsert && !voiceProposal && dictatePhase === "idle" && (
                <div className="dictate-hint-actions">
                  <span className="dictate-hint-text muted">
                    {t("dictation.extractReady")}
                  </span>
                  <button
                    type="button"
                    className="btn"
                    disabled={voiceExtractBusy}
                    onClick={() => void runVoiceExtract()}
                  >
                    {voiceExtractBusy
                      ? t("dictation.extractBusy")
                      : t("dictation.extract")}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={voiceExtractBusy}
                    onClick={clearVoiceExtract}
                  >
                    {t("common.dismiss")}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {voiceProposal && voiceInsert && (
        <VoiceExtractConfirm
          proposal={voiceProposal}
          busy={voiceExtractBusy}
          onInsert={(markdown) => {
            insertBelowRange(voiceInsert.to, markdown);
            clearVoiceExtract();
            onSaved();
          }}
          onReplace={(markdown) => {
            replaceRange(voiceInsert.from, voiceInsert.to, markdown);
            clearVoiceExtract();
            onSaved();
          }}
          onDiscard={clearVoiceExtract}
        />
      )}

      <MetaBar content={content} onContentChange={onContentChange} />

      <div className={`editor-main${pdfOpen && pdfPath ? " with-pdf" : ""}`}>
        <div className={`editor-body ${mode === "split" ? "split" : ""}`}>
          {mode !== "preview" && (
            <div className="editor-source">
              <CodeMirror
                value={content}
                height="100%"
                theme="none"
                basicSetup={{
                  lineNumbers: !phone, // no gutter on phones (#198)
                  foldGutter: false,
                  highlightActiveLine: true,
                }}
                extensions={extensions}
                onChange={onContentChange}
                onCreateEditor={(view) => {
                  viewRef.current = view;
                  setEditorEpoch((n) => n + 1);
                }}
              />
            </div>
          )}
          {mode !== "edit" && (
            <div
              className={`editor-preview${readable ? " editor-preview--readable" : ""}`}
              ref={previewPaneRef}
            >
              <ErrorBoundary area="preview" resetKeys={[notePath, content]} compact>
              <MarkdownPreview
                markdown={content}
                notes={notes}
                corpus={corpus}
                vaultIndex={vaultIndex}
                tasks={tasks}
                events={events}
                onToggleTask={onToggleTask}
                onOpenNote={onOpenNote}
                onCreateWiki={onCreateWiki}
                onStartFocus={onStartFocus}
                onOpenBoard={onOpenBoard}
                onOpenLibrary={onOpenLibrary}
                speakHighlight={speakRange}
              />
              </ErrorBoundary>
            </div>
          )}
        </div>
        {pdfOpen && pdfPath && (
          <PdfPane pdfPath={pdfPath} onClose={() => setPdfOpen(false)} />
        )}
        {(outlineOpen || backlinksOpen || assistOpen) && (
          <div
            className={`editor-side-rail${assistOpen ? " editor-side-rail-assist" : ""}`}
          >
            {assistOpen && (
              <AssistPanel
                onClose={() => {
                  setAssistOpen(false);
                  setAssistSeed(null);
                }}
                seed={assistSeed}
                onSeedConsumed={() => setAssistSeed(null)}
                selectionActions={{
                  replaceSelection,
                  insertBelow: insertBelowSelection,
                  appendCards: appendFlashcards,
                }}
                onError={onError}
                onMessage={onAssistMessage}
                corpus={corpus}
                activeNotePath={notePath}
                actionHandlers={assistActionHandlers}
              />
            )}
            {outlineOpen && (
              <HeadingOutline headings={headings} onJump={jumpToHeading} />
            )}
            {backlinksOpen && (
              <>
                <BacklinksPanel
                  links={backlinks}
                  unlinked={unlinked}
                  onOpen={onOpenNote}
                  onWrapUnlinked={onWrapUnlinked}
                  minLength={unlinkedMinLength}
                  onMinLengthChange={setUnlinkedMinLength}
                />
                <RelatedNotesPanel related={related} onOpen={onOpenNote} />
              </>
            )}
          </div>
        )}
      </div>
      <AudioCaptureOverlay
        open={audioCaptureOpen}
        onClose={() => setAudioCaptureOpen(false)}
        onInsert={(md, meta) => {
          const snippet = md.endsWith("\n") ? md : `${md}\n`;
          const range = insertSnippet(snippet);
          onSaved();
          const transcript = meta?.transcript?.trim();
          if (transcript && range) {
            setVoiceInsert({
              transcript,
              from: range.from,
              to: range.to,
            });
            setVoiceProposal(null);
          }
        }}
        onError={onError}
        onSavedMedia={onMediaSaved}
      />
      <AudioCaptureOverlay
        open={meetingCaptureOpen}
        mode="meeting"
        onClose={() => setMeetingCaptureOpen(false)}
        onInsert={() => {
          /* meeting writes its own note */
        }}
        onError={onError}
        onSavedMedia={onMediaSaved}
        onMeetingNoteReady={(path) => {
          void onOpenNote(path);
        }}
      />
      {showMobileFormatBar ? (
        <MobileFormatBar
          disabled={formatDisabled}
          onUndo={() => {
            const view = viewRef.current;
            if (view) cmUndo(view);
          }}
          onRedo={() => {
            const view = viewRef.current;
            if (view) cmRedo(view);
          }}
          onCheckbox={() => applyLineEdit(ensureCheckboxAtLine)}
          onBullet={() => applyFormat("list")}
          onHeading={() => applyLineEdit(cycleHeadingAtLine)}
          onBold={() => applyFormat("bold")}
          onItalic={() => applyFormat("italic")}
          onLink={() => applyFormat("link")}
          onWiki={() => insertSnippet("[[]]", 2)}
          onTag={() => insertSnippet("#")}
          onCode={() => {
            const view = viewRef.current;
            if (!view) return;
            const { from, to } = view.state.selection.main;
            const result = wrapInlineCode(view.state.doc.toString(), from, to);
            view.dispatch({
              changes: {
                from: 0,
                to: view.state.doc.length,
                insert: result.text,
              },
              selection: {
                anchor: result.selection.from,
                head: result.selection.to,
              },
            });
            onContentChangeRef.current(result.text);
            view.focus();
          }}
          onDue={() => {
            const el = dueInputRef.current;
            if (el && typeof el.showPicker === "function") el.showPicker();
            else el?.click();
          }}
          onEvent={() => {
            const el = eventInputRef.current;
            if (el && typeof el.showPicker === "function") el.showPicker();
            else el?.click();
          }}
          onSlash={() => insertSnippet("/")}
          onHideKeyboard={() => viewRef.current?.contentDOM.blur()}
          dictation={
            dictationAvailable
              ? {
                  recording: dictateRecording,
                  busy: dictateBusy,
                  onStart: startOnDeviceDictate,
                  onStop: () => void stopOnDeviceDictate(),
                }
              : undefined
          }
        />
      ) : null}
      {onOpenShortcuts && (
        <EditorStatusBar
          notePath={notePath}
          content={content}
          modifiedMs={modifiedMs}
          onOpenShortcuts={onOpenShortcuts}
        />
      )}
      <HistoryModal
        notePath={notePath}
        currentContent={content}
        onMessage={onAssistMessage}
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        onRestored={(next) => {
          onContentChange(next);
          onSaved();
        }}
        onError={onError}
      />
      {dialog}
    </div>
  );
}
