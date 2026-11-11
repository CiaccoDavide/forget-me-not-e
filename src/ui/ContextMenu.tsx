import { menuNavIndex } from "./menuNav";
import { clampMenuPosition } from "./contextMenuPosition";
import type { ToolbarMenuItem } from "./ToolbarMenu";
import { useFormFactor } from "../app/platform";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

export type ContextMenuState = {
  x: number;
  y: number;
  label: string;
  items: ToolbarMenuItem[];
};

type Props = {
  state: ContextMenuState | null;
  onClose: () => void;
};

/** Fixed-position menu for right-click / long-press (#94 / #141). */
export function ContextMenu({ state, onClose }: Props) {
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [focusIndex, setFocusIndex] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const formFactor = useFormFactor();
  const asSheet = formFactor === "phone";

  const items = state?.items ?? [];
  const disabledFlags = items.map((i) => Boolean(i.disabled));

  useLayoutEffect(() => {
    if (!state) {
      setPos(null);
      return;
    }
    const flags = state.items.map((i) => Boolean(i.disabled));
    if (asSheet) {
      setPos({ left: 0, top: 0 });
      setFocusIndex(menuNavIndex(flags, -1, "Home"));
      return;
    }
    const el = rootRef.current;
    const w = el?.offsetWidth ?? 168;
    const h = el?.offsetHeight ?? 160;
    setPos(
      clampMenuPosition(
        state.x,
        state.y,
        w,
        h,
        window.innerWidth,
        window.innerHeight,
      ),
    );
    setFocusIndex(menuNavIndex(flags, -1, "Home"));
  }, [state, asSheet]);

  useEffect(() => {
    if (!state || focusIndex < 0) return;
    itemRefs.current[focusIndex]?.focus();
  }, [state, focusIndex]);

  useEffect(() => {
    if (!state) return;
    const onPointer = (event: PointerEvent) => {
      const el = rootRef.current;
      if (!el) return;
      if (event.target instanceof Node && !el.contains(event.target)) {
        onClose();
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [state, onClose]);

  if (!state) return null;

  return (
    <>
      {asSheet ? (
        <div
          className="context-menu-sheet-backdrop"
          aria-hidden
          onPointerDown={(e) => {
            e.preventDefault();
            onClose();
          }}
        />
      ) : null}
      <div
        ref={rootRef}
        id={menuId}
        className={`menu-popover context-menu-popover${asSheet ? " context-menu-sheet" : ""}`}
        role="menu"
        aria-label={state.label}
        style={
          asSheet
            ? undefined
            : {
                position: "fixed",
                left: pos?.left ?? state.x,
                top: pos?.top ?? state.y,
                right: "auto",
                visibility: pos ? "visible" : "hidden",
              }
        }
        onKeyDown={(e) => {
          if (e.key === "Tab") {
            onClose();
            return;
          }
          const next = menuNavIndex(disabledFlags, focusIndex, e.key);
          if (next !== focusIndex) {
            e.preventDefault();
            setFocusIndex(next);
          }
        }}
      >
        {asSheet ? (
          <div className="context-menu-sheet-label">{state.label}</div>
        ) : null}
        {items.map((item, index) => (
          <button
            key={item.id}
            ref={(el) => {
              itemRefs.current[index] = el;
            }}
            type="button"
            role="menuitem"
            tabIndex={index === focusIndex ? 0 : -1}
            className={`menu-popover-item${item.danger ? " danger" : ""}`}
            disabled={item.disabled}
            onClick={() => {
              onClose();
              item.onSelect();
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
    </>
  );
}
