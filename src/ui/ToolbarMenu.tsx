import type { LucideIcon } from "lucide-react";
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
  const menuId = useId();

  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      const el = rootRef.current;
      if (!el) return;
      if (event.target instanceof Node && !el.contains(event.target)) {
        close();
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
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
        onClick={() => setOpen((v) => !v)}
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
        >
          {panel ? (
            panel
          ) : (
            items.map((item) => (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                className={`menu-popover-item${item.danger ? " danger" : ""}`}
                disabled={item.disabled}
                onClick={() => {
                  close();
                  item.onSelect();
                }}
              >
                {item.label}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
