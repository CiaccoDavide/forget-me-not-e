import { useEffect, type RefObject } from "react";
import { attachFocusTrap } from "./focusTrap";

/** Trap focus inside `ref` while `active` is true; restore focus on cleanup. */
export function useFocusTrap(
  ref: RefObject<HTMLElement | null>,
  active = true,
) {
  useEffect(() => {
    if (!active) return;
    const root = ref.current;
    if (!root) return;
    const previous = document.activeElement as HTMLElement | null;
    // Defer so callers can focus an inner control first.
    const id = window.requestAnimationFrame(() => {
      // no-op; focus already set by caller
    });
    const release = attachFocusTrap(root, previous);
    return () => {
      window.cancelAnimationFrame(id);
      release();
    };
  }, [ref, active]);
}
