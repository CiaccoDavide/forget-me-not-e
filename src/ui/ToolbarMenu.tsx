import type { LucideIcon } from "lucide-react";
import { menuNavIndex } from "./menuNav";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type ToolbarMenuItem = {
  id: string;
  label: string;
  danger?: boolean;
  disabled?: boolean;
  /** Set for single-choice items (e.g. sort order): rendered as a radio item. */
  checked?: boolean;
  /** Heading shown above the first item of each group (long menus, #198). */
  group?: string;
  onSelect: () => void;
};

type Props = {
  label: string;
  items?: ToolbarMenuItem[];
  /** Custom panel body (e.g. filter chips). Takes precedence over items. */
  panel?: ReactNode;
  /** Highlight the trigger when a destination is active. */
  active?: boolean;
  className?: string;
  title?: string;
  /** Align popover to the left edge of the trigger. */
  align?: "left" | "right";
  /** When set, trigger is icon-only (label used for a11y/title). */
  icon?: LucideIcon;
};

export function ToolbarMenu({
  label,
  items = [],
  panel,
  active = false,
  className = "",
  title,
  align = "right",
  icon: Icon,
}: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [focusIndex, setFocusIndex] = useState(-1);
  const menuId = useId();
  const disabledFlags = items.map((i) => Boolean(i.disabled));

  const close = useCallback((returnFocus = false) => {
    setOpen(false);
    setFocusIndex(-1);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  const openWith = (key: "ArrowDown" | "ArrowUp" | "Home") => {
    setOpen(true);
    if (!panel) setFocusIndex(menuNavIndex(disabledFlags, -1, key === "ArrowUp" ? "End" : "Home"));
  };

  // Move DOM focus to the active item (WAI-ARIA menu button, #66).
  useEffect(() => {
    if (open && focusIndex >= 0) itemRefs.current[focusIndex]?.focus();
  }, [open, focusIndex]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      const el = rootRef.current;
      if (!el) return;
      if (event.target instanceof Node && !el.contains(event.target)) {
        close();
      }
    };
    document.addEventListener("mousedown", onPointer);
    return () => {
      document.removeEventListener("mousedown", onPointer);
    };
  }, [open, close]);

  const triggerTitle = title ?? label;

  return (
    <div className={`toolbar-menu ${className}`.trim()} ref={rootRef}>
      <button
        type="button"
        className={`btn btn-ghost toolbar-menu-trigger${Icon ? " btn-icon" : ""}${active ? " active" : ""}`}
        aria-haspopup={panel ? "dialog" : "menu"}
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={label}
        title={triggerTitle}
        ref={triggerRef}
        onClick={() => (open ? close() : openWith("Home"))}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            openWith(e.key);
          }
        }}
      >
        {Icon ? (
          <Icon size={16} strokeWidth={1.75} aria-hidden />
        ) : (
          <>
            {label}
            <span className="toolbar-menu-caret" aria-hidden>
              ▾
            </span>
          </>
        )}
      </button>
      {open && (
        <div
          id={menuId}
          className={`menu-popover${align === "left" ? " align-left" : ""}`}
          role={panel ? "dialog" : "menu"}
          aria-label={label}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              // Close only this menu, not the panel underneath (#66).
              e.preventDefault();
              e.stopPropagation();
              close(true);
              return;
            }
            if (e.key === "Tab") {
              close();
              return;
            }
            if (panel) return;
            const next = menuNavIndex(disabledFlags, focusIndex, e.key);
            if (next !== focusIndex) {
              e.preventDefault();
              setFocusIndex(next);
            }
          }}
        >
          {panel ? (
            panel
          ) : (
            items.map((item, index) => [
              item.group && item.group !== items[index - 1]?.group ? (
                <div
                  key={`group:${item.group}`}
                  className="menu-popover-group"
                  role="presentation"
                >
                  {item.group}
                </div>
              ) : null,
              <button
                key={item.id}
                ref={(el) => {
                  itemRefs.current[index] = el;
                }}
                type="button"
                role={item.checked === undefined ? "menuitem" : "menuitemradio"}
                aria-checked={item.checked}
                tabIndex={index === focusIndex ? 0 : -1}
                className={`menu-popover-item${item.danger ? " danger" : ""}${item.checked ? " checked" : ""}`}
                disabled={item.disabled}
                onClick={() => {
                  close(true);
                  item.onSelect();
                }}
              >
                {item.label}
              </button>,
            ])
          )}
        </div>
      )}
    </div>
  );
}
