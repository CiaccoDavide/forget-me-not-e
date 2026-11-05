import type { LucideIcon } from "lucide-react";

type Props = {
  icon: LucideIcon;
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
      <Icon size={16} strokeWidth={1.75} aria-hidden />
    </button>
  );
}
