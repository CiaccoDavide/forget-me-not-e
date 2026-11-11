import { useCallback, useEffect, useRef, useState } from "react";
import type { ToastActionNotice } from "../ui/Toast";
import { createUndoStack, type UndoStack } from "./undoStack";

const DEFAULT_MS = 8000;

/**
 * Session undo stack + actionable toast notices (#122).
 */
export function useAppUndo(opts: {
  undoLabel: string;
  onUndoError: (message: string) => void;
}) {
  const stackRef = useRef<UndoStack>(createUndoStack());
  const [notices, setNotices] = useState<ToastActionNotice[]>([]);
  const timersRef = useRef(new Map<string, number>());
  const undoLabel = opts.undoLabel;
  const onUndoError = opts.onUndoError;

  const clearTimer = (id: string) => {
    const t = timersRef.current.get(id);
    if (t != null) {
      window.clearTimeout(t);
      timersRef.current.delete(id);
    }
  };

  const dismissNotice = useCallback((id: string) => {
    clearTimer(id);
    setNotices((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const clearAll = useCallback(() => {
    for (const id of timersRef.current.keys()) clearTimer(id);
    timersRef.current.clear();
    stackRef.current.clear();
    setNotices([]);
  }, []);

  const pushUndo = useCallback(
    (message: string, undo: () => Promise<void>) => {
      const entry = stackRef.current.push({
        label: message,
        undo,
      });
      const runUndo = async () => {
        clearTimer(entry.id);
        stackRef.current.remove(entry.id);
        setNotices((prev) => prev.filter((n) => n.id !== entry.id));
        try {
          await undo();
        } catch (e) {
          onUndoError(e instanceof Error ? e.message : String(e));
        }
      };
      setNotices((prev) => [
        ...prev.filter((n) => n.id !== entry.id),
        {
          id: entry.id,
          message,
          actionLabel: undoLabel,
          onAction: runUndo,
        },
      ]);
      clearTimer(entry.id);
      timersRef.current.set(
        entry.id,
        window.setTimeout(() => {
          dismissNotice(entry.id);
          // Keep stack entry until timeout so ⌘Z still works briefly after toast gone?
          // Issue: toast ~8s; stack can keep until undone or vault switch.
          // Remove from stack on timeout so stale undos don't linger forever.
          stackRef.current.remove(entry.id);
        }, DEFAULT_MS),
      );
      return entry.id;
    },
    [dismissNotice, onUndoError, undoLabel],
  );

  const undoLast = useCallback(async () => {
    const entry = stackRef.current.pop();
    if (!entry) return false;
    clearTimer(entry.id);
    setNotices((prev) => prev.filter((n) => n.id !== entry.id));
    try {
      await entry.undo();
    } catch (e) {
      onUndoError(e instanceof Error ? e.message : String(e));
    }
    return true;
  }, [onUndoError]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const id of [...timers.keys()]) {
        const handle = timers.get(id);
        if (handle != null) window.clearTimeout(handle);
      }
      timers.clear();
    };
  }, []);

  return {
    notices,
    dismissNotice,
    pushUndo,
    undoLast,
    clearAll,
    hasUndo: () => stackRef.current.size() > 0,
  };
}
