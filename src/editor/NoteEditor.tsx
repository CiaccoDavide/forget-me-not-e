import { markdown } from "@codemirror/lang-markdown";
import { EditorView, keymap } from "@codemirror/view";
import CodeMirror from "@uiw/react-codemirror";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { scriptStub, type ScriptKind } from "../scripts";
import { toggleTaskAt, toggleTaskAtCursorLine } from "../tasks/parse";
import { localVault } from "../vault/api";
import { MarkdownPreview } from "./MarkdownPreview";
import { MetaBar } from "./MetaBar";

type Props = {
  notePath: string;
  noteName: string;
  content: string;
  onContentChange: (value: string) => void;
  onSaved: () => void;
  onRename: () => void;
  onDelete: () => void;
  dirty: boolean;
  saving: boolean;
  /** 0-based line to reveal once after open from search. */
  revealLine?: number | null;
  onRevealLineDone?: () => void;
};

type ViewMode = "edit" | "split" | "preview";

export function NoteEditor({
  notePath,
  noteName,
  content,
  onContentChange,
  onSaved,
  onRename,
  onDelete,
  dirty,
  saving,
  revealLine = null,
  onRevealLineDone,
}: Props) {
  const [mode, setMode] = useState<ViewMode>("split");
  const viewRef = useRef<EditorView | null>(null);
  const contentRef = useRef(content);
  contentRef.current = content;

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

  const extensions = useMemo(
    () => [
      markdown(),
      EditorView.lineWrapping,
      keymap.of([
        {
          key: "Mod-Enter",
          run: (view) => {
            const line = view.state.doc.lineAt(view.state.selection.main.head);
            const next = toggleTaskAtCursorLine(
              view.state.doc.toString(),
              line.number - 1,
            );
            if (next === view.state.doc.toString()) return false;
            onContentChange(next);
            return true;
          },
        },
      ]),
      EditorView.theme({
        "&": { backgroundColor: "transparent" },
        ".cm-content": { padding: "1.1rem 1.25rem" },
        "&.cm-focused .cm-cursor": { borderLeftColor: "#8eb4d8" },
        ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": {
          background: "rgba(142, 180, 216, 0.22) !important",
        },
      }),
    ],
    [onContentChange],
  );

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
              onClick={() => setMode("edit")}
            >
              Edit
            </button>
            <button
              type="button"
              className={mode === "split" ? "active" : ""}
              onClick={() => setMode("split")}
            >
              Split
            </button>
            <button
              type="button"
              className={mode === "preview" ? "active" : ""}
              onClick={() => setMode("preview")}
            >
              Preview
            </button>
          </div>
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
              }}
            />
          </div>
        )}
        {mode !== "edit" && (
          <div className="editor-preview">
            <MarkdownPreview markdown={content} onToggleTask={onToggleTask} />
          </div>
        )}
      </div>
    </div>
  );
}
