import { useEffect, useRef, type ReactNode } from "react";
import { useFocusTrap } from "./useFocusTrap";

type Props = {
  open: boolean;
  onClose: () => void;
  /** Accessible name (or use `labelledBy` with the id of a visible title). */
  label?: string;
  labelledBy?: string;
  /** Wider panel (palette-style lists). */
  wide?: boolean;
  /** Close when clicking outside the panel (default true). */
  closeOnBackdrop?: boolean;
  className?: string;
  children: ReactNode;
};

/**
 * Shared dialog shell (#60): overlay, `role="dialog"` + `aria-modal`,
 * accessible name, focus trap with focus restore, Escape and backdrop close.
 * Use for new dialogs. Nested confirm dialogs (`useDialog`) should be rendered
 * outside `children`; they handle Escape first.
 */
export function Modal({
  open,
  onClose,
  label,
  labelledBy,
  wide,
  closeOnBackdrop = true,
  className,
  children,
}: Props) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(panelRef, open);

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) panel.focus();
  }, [open]);

  if (!open) return null;
  return (
    <div
      className="palette-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (closeOnBackdrop && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`palette-panel${wide ? " palette-panel-wide" : " app-dialog-panel"}${className ? ` ${className}` : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={labelledBy ? undefined : label}
        aria-labelledby={labelledBy}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !e.defaultPrevented) {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}
