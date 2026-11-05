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
};

export function ToolbarMenu({
  label,
  items = [],
  panel,
  active = false,
  className = "",
  title,
  align = "right",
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

  return (
    <div className={`toolbar-menu ${className}`.trim()} ref={rootRef}>
      <button
        type="button"
        className={`btn btn-ghost toolbar-menu-trigger${active ? " active" : ""}`}
        aria-haspopup={panel ? "dialog" : "menu"}
        aria-expanded={open}
        aria-controls={menuId}
        title={title ?? label}
        onClick={() => setOpen((v) => !v)}
      >
        {label}
        <span className="toolbar-menu-caret" aria-hidden>
          ▾
        </span>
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
