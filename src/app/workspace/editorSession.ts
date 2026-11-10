/**
 * Editor content / dirty / save session (#98).
 * Shell code uses this instead of loose `useState` for those fields.
 * Refs stay synchronous so saveCoordinator (#39) never misses a keystroke.
 */
import {
  useCallback,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import {
  createSaveCoordinator,
  type SaveCoordinator,
} from "../saveCoordinator";

export type EditorSessionWrite = (path: string, text: string) => Promise<void>;

export type EditorSessionSaved = (
  snap: { path: string; text: string },
  current: boolean,
) => void;

export type EditorSession = {
  content: string;
  dirty: boolean;
  saving: boolean;
  contentRef: MutableRefObject<string>;
  dirtyRef: MutableRefObject<boolean>;
  setContent: (text: string) => void;
  setDirty: (dirty: boolean) => void;
  setSaving: (saving: boolean) => void;
  /** Replace editor text and clear dirty (disk reload / open note). */
  showText: (text: string) => void;
  /** Clear the editor (e.g. after deleting the open note). */
  clearEditor: () => void;
  onContentChange: (value: string) => void;
  persist: () => Promise<void>;
  saveTimer: MutableRefObject<number | null>;
  saverRef: MutableRefObject<SaveCoordinator | null>;
};

type Opts = {
  activePathRef: MutableRefObject<string | null>;
  /** Debounce ms for autosave; read via ref so the timer always sees the latest. */
  saveDebounceMsRef: MutableRefObject<number>;
  write: EditorSessionWrite;
  onSaved: EditorSessionSaved;
  onPersistError: (message: string) => void;
};

export function useEditorSession(opts: Opts): EditorSession {
  const [content, setContentState] = useState("");
  const [dirty, setDirtyState] = useState(false);
  const [saving, setSaving] = useState(false);

  const contentRef = useRef("");
  const dirtyRef = useRef(false);
  const saveTimer = useRef<number | null>(null);
  const savesInFlightRef = useRef(0);

  const writeRef = useRef(opts.write);
  writeRef.current = opts.write;
  const onSavedRef = useRef(opts.onSaved);
  onSavedRef.current = opts.onSaved;
  const onPersistErrorRef = useRef(opts.onPersistError);
  onPersistErrorRef.current = opts.onPersistError;
  const activePathRef = opts.activePathRef;
  const saveDebounceMsRef = opts.saveDebounceMsRef;

  const setContent = useCallback((text: string) => {
    contentRef.current = text;
    setContentState(text);
  }, []);

  const setDirty = useCallback((next: boolean) => {
    dirtyRef.current = next;
    setDirtyState(next);
  }, []);

  const showText = useCallback((text: string) => {
    contentRef.current = text;
    dirtyRef.current = false;
    setContentState(text);
    setDirtyState(false);
  }, []);

  const clearEditor = useCallback(() => {
    contentRef.current = "";
    dirtyRef.current = false;
    setContentState("");
    setDirtyState(false);
  }, []);

  const saverRef = useRef<SaveCoordinator | null>(null);
  if (!saverRef.current) {
    saverRef.current = createSaveCoordinator({
      read: () => ({
        path: activePathRef.current,
        text: contentRef.current,
        dirty: dirtyRef.current,
      }),
      write: (path, text) => writeRef.current(path, text),
      onSaved: (snap, current) => {
        if (current) {
          dirtyRef.current = false;
          setDirtyState(false);
        }
        onSavedRef.current(snap, current);
      },
    });
  }

  const persist = useCallback(async () => {
    savesInFlightRef.current += 1;
    setSaving(true);
    try {
      await saverRef.current!.save();
    } catch (err) {
      onPersistErrorRef.current(
        err instanceof Error ? err.message : String(err),
      );
    } finally {
      savesInFlightRef.current -= 1;
      if (savesInFlightRef.current === 0) setSaving(false);
    }
  }, []);

  const onContentChange = useCallback(
    (value: string) => {
      contentRef.current = value;
      dirtyRef.current = true;
      setContentState(value);
      setDirtyState(true);
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        void persist();
      }, saveDebounceMsRef.current);
    },
    [persist, saveDebounceMsRef],
  );

  return {
    content,
    dirty,
    saving,
    contentRef,
    dirtyRef,
    setContent,
    setDirty,
    setSaving,
    showText,
    clearEditor,
    onContentChange,
    persist,
    saveTimer,
    saverRef,
  };
}
