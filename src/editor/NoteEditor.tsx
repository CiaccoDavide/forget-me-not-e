import { indentUnit } from "@codemirror/language";
import { markdown } from "@codemirror/lang-markdown";
import {
  highlightSelectionMatches,
  search,
  searchKeymap,
} from "@codemirror/search";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import CodeMirror from "@uiw/react-codemirror";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { scriptStub, type ScriptKind } from "../scripts";
import { setEventOnLine } from "../events/parse";
import { setFocusOnLine } from "../focus/parse";
import {
  composeDueIso,
  setDueOnLine,
  TASK_LINE_RE,
  toggleTaskAt,
  toggleTaskAtCursorLine,
} from "../tasks/parse";
import { useDialog } from "../ui/useDialog";
import { localVault } from "../vault/api";
import type { EditorViewMode } from "../vault/types";
import { exportNoteAsHtml, printNoteAsPdf } from "./exportNote";
import { applyMarkdownFormat, type FormatKind } from "./formatMarkdown";
import { HeadingOutline } from "./HeadingOutline";
import { MarkdownPreview } from "./MarkdownPreview";
import { MetaBar } from "./MetaBar";
import { parseHeadings } from "./parseHeadings";

type Props = {
  notePath: string;
  noteName: string;
  content: string;
  notes: { path: string; name: string }[];
  viewMode: EditorViewMode;
  onViewModeChange: (mode: EditorViewMode) => void;
  onContentChange: (value: string) => void;
  onSaved: () => void;
  onRename: () => void;
  onDuplicate: () => void;
  onReveal: () => void;
  revealLabel: string;
  onDelete: () => void;
  onOpenNote: (path: string) => void;
  onError?: (message: string) => void;
  dirty: boolean;
  saving: boolean;
  fontSize?: number;
  tabWidth?: number;
  /** 0-based line to reveal once after open from search. */
  revealLine?: number | null;
  onRevealLineDone?: () => void;
  /** Open Focus panel with a countdown linked to this note. */
  onStartFocus?: (minutes: number) => void;
};

export function NoteEditor({
  notePath,
  noteName,
  content,
  notes,
  viewMode,
  onViewModeChange,
  onContentChange,
  onSaved,
  onRename,
  onDuplicate,
  onReveal,
  revealLabel,
  onDelete,
  onOpenNote,
  onError,
  dirty,
  saving,
  fontSize = 13.5,
  tabWidth = 2,
  revealLine = null,
  onRevealLineDone,
  onStartFocus,
}: Props) {
  const mode = viewMode;
  const { prompt, dialog } = useDialog();
  const viewRef = useRef<EditorView | null>(null);
  const previewPaneRef = useRef<HTMLDivElement | null>(null);
  const dueInputRef = useRef<HTMLInputElement | null>(null);
  const dueTimeRef = useRef<HTMLInputElement | null>(null);
  const eventInputRef = useRef<HTMLInputElement | null>(null);
  const eventTimeRef = useRef<HTMLInputElement | null>(null);
  const [editorEpoch, setEditorEpoch] = useState(0);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const contentRef = useRef(content);
  contentRef.current = content;
  const onContentChangeRef = useRef(onContentChange);
  onContentChangeRef.current = onContentChange;

  const headings = useMemo(() => parseHeadings(content), [content]);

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
    onRevealLineDone?.();
  }, [revealLine, notePath, content, onRevealLineDone]);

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

  const applyDueFromPicker = useCallback(
    (datePart: string) => {
      const timePart = dueTimeRef.current?.value?.trim() || null;
      const iso = composeDueIso(datePart, timePart);
      if (iso) applyDueDate(iso);
    },
    [applyDueDate],
  );

  const applyEventFromPicker = useCallback(
    async (datePart: string) => {
      const view = viewRef.current;
      if (!view) return;
      const timePart = eventTimeRef.current?.value?.trim() || null;
      const iso = composeDueIso(datePart, timePart);
      if (!iso) return;
      const title = await prompt("Event title (optional)", "");
      if (title === null) return;
      const line = view.state.doc.lineAt(view.state.selection.main.head);
      const lineIndex = line.number - 1;
      const next = setEventOnLine(
        view.state.doc.toString(),
        lineIndex,
        iso,
        title.trim() || null,
      );
      if (next === view.state.doc.toString()) return;
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: next },
      });
      onContentChangeRef.current(next);
      view.focus();
    },
    [prompt],
  );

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

  const applyFormatRef = useRef(applyFormat);
  applyFormatRef.current = applyFormat;

  const extensions = useMemo(
    () => [
      markdown(),
      EditorView.lineWrapping,
      EditorState.tabSize.of(tabWidth),
      indentUnit.of(" ".repeat(Math.max(1, tabWidth))),
      search(),
      highlightSelectionMatches(),
      keymap.of([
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
      ]),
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
    [fontSize, tabWidth],
  );

  const runExportHtml = async () => {
    setExportBusy(true);
    try {
      await exportNoteAsHtml(noteName, contentRef.current);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : String(err));
    } finally {
      setExportBusy(false);
    }
  };

  const runPrintPdf = async () => {
    setExportBusy(true);
    try {
      await printNoteAsPdf(noteName, contentRef.current);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : String(err));
    } finally {
      setExportBusy(false);
    }
  };

  const insertSnippet = useCallback(
    (snippet: string) => {
      const view = viewRef.current;
      if (view) {
        const { from, to } = view.state.selection.main;
        view.dispatch({
          changes: { from, to, insert: snippet },
          selection: { anchor: from + snippet.length },
        });
      } else {
        const cur = contentRef.current;
        onContentChange(cur ? `${cur}\n\n${snippet}` : snippet);
      }
    },
    [onContentChange],
  );

  const insertScript = useCallback(
    (kind: ScriptKind) => {
      insertSnippet(scriptStub(kind));
    },
    [insertSnippet],
  );

  const insertImageMarkdown = useCallback(
    async (file: File) => {
      const buffer = new Uint8Array(await file.arrayBuffer());
      const relative = await localVault.importMedia(buffer, file.name);
      const snippet = `![${file.name}](${relative})`;
      insertSnippet(snippet.endsWith("\n") ? snippet : `${snippet}\n`);
      onSaved();
    },
    [insertSnippet, onSaved],
  );

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (!file) continue;
          event.preventDefault();
          void insertImageMarkdown(file);
          break;
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [insertImageMarkdown]);

  const onDrop = async (event: React.DragEvent) => {
    event.preventDefault();
    const files = Array.from(event.dataTransfer.files).filter((f) =>
      f.type.startsWith("image/"),
    );
    for (const file of files) {
      await insertImageMarkdown(file);
    }
  };

  const status = saving ? "Saving…" : dirty ? "Unsaved" : "Saved";
  const statusClass = saving || dirty ? "dirty" : "saved";
  const formatDisabled = mode === "preview";

  return (
    <div
      className="editor-pane"
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
    >
      <div className="editor-toolbar">
        <div className="editor-toolbar-left">
          <div className="editor-title">{noteName}</div>
          <span className={`save-status ${statusClass}`}>{status}</span>
        </div>
        <div className="editor-toolbar-right">
          <div className="segmented">
            <button
              type="button"
              className={mode === "edit" ? "active" : ""}
              onClick={() => onViewModeChange("edit")}
            >
              Edit
            </button>
            <button
              type="button"
              className={mode === "split" ? "active" : ""}
              onClick={() => onViewModeChange("split")}
            >
              Split
            </button>
            <button
              type="button"
              className={mode === "preview" ? "active" : ""}
              onClick={() => onViewModeChange("preview")}
            >
              Preview
            </button>
          </div>
          <div className="format-toolbar">
            <button
              type="button"
              className="btn btn-ghost btn-format"
              title="Bold (⌘B)"
              disabled={formatDisabled}
              onClick={() => applyFormat("bold")}
            >
              <strong>B</strong>
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-format"
              title="Italic (⌘I)"
              disabled={formatDisabled}
              onClick={() => applyFormat("italic")}
            >
              <em>I</em>
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-format"
              title="Link (⌘K in editor)"
              disabled={formatDisabled}
              onClick={() => applyFormat("link")}
            >
              Link
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-format"
              title="Bullet list (⌘⇧8)"
              disabled={formatDisabled}
              onClick={() => applyFormat("list")}
            >
              List
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-format"
              title="Set @due on current checklist line"
              disabled={formatDisabled}
              onClick={() =>
                dueInputRef.current?.showPicker?.() ??
                dueInputRef.current?.click()
              }
            >
              Due
            </button>
            <input
              ref={dueTimeRef}
              type="time"
              className="due-time-input"
              title="Optional due time (with Due)"
              disabled={formatDisabled}
              aria-label="Optional due time"
            />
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
            <button
              type="button"
              className="btn btn-ghost btn-format"
              title="Insert @event on current line"
              disabled={formatDisabled}
              onClick={() =>
                eventInputRef.current?.showPicker?.() ??
                eventInputRef.current?.click()
              }
            >
              Event
            </button>
            <input
              ref={eventTimeRef}
              type="time"
              className="due-time-input"
              title="Optional event time (with Event)"
              disabled={formatDisabled}
              aria-label="Optional event time"
            />
            <input
              ref={eventInputRef}
              type="date"
              className="due-date-input"
              tabIndex={-1}
              aria-hidden
              onChange={(e) => {
                const v = e.target.value;
                if (v) void applyEventFromPicker(v);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              className="btn btn-ghost btn-format"
              title="Insert @focus(25m) on current line"
              disabled={formatDisabled}
              onClick={() => {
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
              }}
            >
              @focus
            </button>
            {onStartFocus && (
              <button
                type="button"
                className="btn btn-ghost btn-format"
                title="Start 25m focus on this note"
                onClick={() => onStartFocus(25)}
              >
                Start 25m
              </button>
            )}
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            title="Toggle heading outline"
            aria-pressed={outlineOpen}
            onClick={() => setOutlineOpen((open) => !open)}
          >
            Outline
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            title="Insert canvas script block"
            onClick={() => insertScript("tmn-script")}
          >
            Script
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            title="Insert Three.js script block"
            onClick={() => insertScript("tmn-three")}
          >
            Three
          </button>
          <button type="button" className="btn btn-ghost" onClick={onRename}>
            Rename
          </button>
          <button type="button" className="btn btn-ghost" onClick={onDuplicate}>
            Duplicate
          </button>
          <button type="button" className="btn btn-ghost" onClick={onReveal}>
            {revealLabel}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={exportBusy}
            title="Export note as HTML"
            onClick={() => void runExportHtml()}
          >
            HTML
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={exportBusy}
            title="Print / save as PDF"
            onClick={() => void runPrintPdf()}
          >
            PDF
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-danger"
            onClick={onDelete}
          >
            Delete
          </button>
          <span className="muted mono" style={{ fontSize: "0.7rem" }}>
            {notePath}
          </span>
        </div>
      </div>

      <MetaBar content={content} onContentChange={onContentChange} />

      <div className="editor-main">
        <div className={`editor-body ${mode === "split" ? "split" : ""}`}>
          {mode !== "preview" && (
            <div className="editor-source">
              <CodeMirror
                value={content}
                height="100%"
                theme="none"
                basicSetup={{
                  lineNumbers: true,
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
            <div className="editor-preview" ref={previewPaneRef}>
              <MarkdownPreview
                markdown={content}
                notes={notes}
                onToggleTask={onToggleTask}
                onOpenNote={onOpenNote}
                onStartFocus={onStartFocus}
              />
            </div>
          )}
        </div>
        {outlineOpen && (
          <HeadingOutline headings={headings} onJump={jumpToHeading} />
        )}
      </div>
      {dialog}
    </div>
  );
}
