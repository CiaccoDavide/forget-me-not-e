import { t } from "../i18n";

/** Small loading indicator, announced to screen readers (#69). */
export function Spinner({ label, inline = false }: { label?: string; inline?: boolean }) {
  const text = label ?? t("common.loading");
  return (
    <span className={`spinner${inline ? " spinner--inline" : ""}`} role="status">
      <span className="spinner-ring" aria-hidden />
      {inline ? <span className="visually-hidden">{text}</span> : <span className="muted">{text}</span>}
    </span>
  );
}
