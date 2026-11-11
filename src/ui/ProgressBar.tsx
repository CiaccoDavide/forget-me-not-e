import { parseDownloadProgress } from "./parseDownloadProgress";
import "./progressBar.css";

type Props = {
  /** Free-text status from the shared downloader, or a custom label. */
  label?: string | null;
  /** Explicit 0..1; overrides parsing from `label`. */
  ratio?: number | null;
  className?: string;
};

/**
 * Shared download progress (#158): determinate when ratio/total known,
 * indeterminate otherwise.
 */
export function ProgressBar({ label, ratio, className }: Props) {
  const parsed = parseDownloadProgress(label);
  const text = label?.trim() || parsed?.label || "";
  const value =
    ratio != null && Number.isFinite(ratio)
      ? Math.min(1, Math.max(0, ratio))
      : (parsed?.ratio ?? null);
  const determinate = value != null;
  return (
    <div className={`tmn-progress${className ? ` ${className}` : ""}`}>
      {text ? <div className="tmn-progress-label muted">{text}</div> : null}
      <div
        className={`tmn-progress-track${determinate ? "" : " is-indeterminate"}`}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={determinate ? Math.round(value! * 100) : undefined}
        aria-busy={determinate ? undefined : true}
        aria-label={text || undefined}
      >
        <div
          className="tmn-progress-fill"
          style={determinate ? { width: `${value! * 100}%` } : undefined}
        />
      </div>
    </div>
  );
}
