import type { LucideIcon } from "lucide-react";

type Props = {
  icon: LucideIcon;
  /** Mirror the icon in right-to-left languages (back/prev/next arrows), #64. */
  flipInRtl?: boolean;
  title: string;
  onClick?: () => void;
  active?: boolean;
  danger?: boolean;
  className?: string;
  disabled?: boolean;
  "aria-pressed"?: boolean;
};

export function IconBtn({
  icon: Icon,
  title,
  onClick,
  active,
  danger,
  className,
  flipInRtl,
  disabled,
  "aria-pressed": ariaPressed,
}: Props) {
  const classes = [
    "btn",
    "btn-icon",
    "btn-ghost",
    active ? "active" : "",
    danger ? "btn-danger" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      type="button"
      className={classes}
      title={title}
      aria-label={title}
      aria-pressed={ariaPressed}
      onClick={onClick}
      disabled={disabled}
    >
      <Icon size={16} strokeWidth={1.75} aria-hidden className={flipInRtl ? "rtl-flip" : undefined} />
    </button>
  );
}
