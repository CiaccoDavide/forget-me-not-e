/**
 * Long-press for touch context menus (#141).
 * Cancels if the pointer moves past `moveThreshold` (scroll/drag).
 */
import {
  useCallback,
  useRef,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";

export type LongPressHandlers = {
  onPointerDown: (e: ReactPointerEvent) => void;
  onPointerMove: (e: ReactPointerEvent) => void;
  onPointerUp: (e: ReactPointerEvent) => void;
  onPointerCancel: (e: ReactPointerEvent) => void;
  onContextMenu: (e: ReactMouseEvent) => void;
};

type Options = {
  /** ms before fire (default 480). */
  delayMs?: number;
  /** px of movement that cancels (default 10). */
  moveThreshold?: number;
  /** Called with client coordinates when the long-press fires. */
  onLongPress: (x: number, y: number) => void;
  /** Also open on the native contextmenu event (right-click). Default true. */
  bindContextMenu?: boolean;
};

export function useLongPress({
  delayMs = 480,
  moveThreshold = 10,
  onLongPress,
  bindContextMenu = true,
}: Options): LongPressHandlers {
  const timer = useRef<number | null>(null);
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const fired = useRef(false);
  const onLongPressRef = useRef(onLongPress);
  onLongPressRef.current = onLongPress;

  const clear = useCallback(() => {
    if (timer.current != null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    start.current = null;
  }, []);

  const onPointerDown = useCallback(
    (e: ReactPointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      fired.current = false;
      start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
      timer.current = window.setTimeout(() => {
        timer.current = null;
        const s = start.current;
        if (!s) return;
        fired.current = true;
        onLongPressRef.current(s.x, s.y);
      }, delayMs);
    },
    [delayMs],
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent) => {
      const s = start.current;
      if (!s || s.id !== e.pointerId) return;
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      if (dx * dx + dy * dy > moveThreshold * moveThreshold) clear();
    },
    [clear, moveThreshold],
  );

  const onPointerUp = useCallback(
    (e: ReactPointerEvent) => {
      const s = start.current;
      if (s && s.id === e.pointerId) clear();
      // Swallow the click that follows a successful long-press.
      if (fired.current) {
        e.preventDefault();
        e.stopPropagation();
        fired.current = false;
      }
    },
    [clear],
  );

  const onPointerCancel = useCallback(() => {
    clear();
    fired.current = false;
  }, [clear]);

  const onContextMenu = useCallback(
    (e: ReactMouseEvent) => {
      if (!bindContextMenu) return;
      e.preventDefault();
      e.stopPropagation();
      clear();
      onLongPressRef.current(e.clientX, e.clientY);
    },
    [bindContextMenu, clear],
  );

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onContextMenu,
  };
}
