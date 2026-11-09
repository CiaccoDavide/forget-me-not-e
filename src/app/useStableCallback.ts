import { useCallback, useRef } from "react";

/**
 * A callback whose identity never changes but always calls the latest `fn`.
 * Use for event handlers passed to memoized children (#51), so a parent
 * re-render (e.g. every keystroke) doesn't force them to re-render.
 * Don't use it for functions whose *result* depends on changing data that
 * the child renders (use `useCallback` with real deps for those).
 */
export function useStableCallback<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useRef(fn);
  ref.current = fn;
  return useCallback((...args: A) => ref.current(...args), []);
}
