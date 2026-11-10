import { friendlyError } from "../app/errorMessages";
import { t } from "../i18n";
import type { CrashReport } from "../vault/api";

type Props = {
  error: string | null;
  ok: string | null;
  onDismissError: () => void;
  crash?: CrashReport | null;
  onOpenCrashLog?: () => void;
  onCopyCrash?: () => void;
  onDismissCrash?: () => void;
};

/**
 * Bottom-center notifications (#58): above every dialog, announced to screen
 * readers, and backend errors shown in plain words with the raw text under
 * "Details". Crash notice from a prior run (#91).
 */
export function Toast({
  error,
  ok,
  onDismissError,
  crash = null,
  onOpenCrashLog,
  onCopyCrash,
  onDismissCrash,
}: Props) {
  if (crash) {
    return (
      <div className="app-toast app-toast--error" role="alert">
        <span className="app-toast-text">{t("crash.unexpected")}</span>
        {onOpenCrashLog && (
          <button type="button" className="btn btn-ghost" onClick={onOpenCrashLog}>
            {t("crash.openLog")}
          </button>
        )}
        {onCopyCrash && (
          <button type="button" className="btn btn-ghost" onClick={onCopyCrash}>
            {t("errors.copyDetails")}
          </button>
        )}
        {onDismissCrash && (
          <button type="button" className="btn btn-ghost" onClick={onDismissCrash}>
            {t("common.dismiss")}
          </button>
        )}
      </div>
    );
  }
  if (error) {
    const { message, details } = friendlyError(error, t);
    return (
      <div className="app-toast app-toast--error" role="alert">
        <span className="app-toast-text">{message}</span>
        {details && (
          <details className="app-toast-details">
            <summary>{t("errors.details")}</summary>
            <code>{details}</code>
          </details>
        )}
        <button type="button" className="btn btn-ghost" onClick={onDismissError}>
          {t("common.dismiss")}
        </button>
      </div>
    );
  }
  if (ok) {
    return (
      <div className="app-toast app-toast--ok" role="status">
        {ok}
      </div>
    );
  }
  return null;
}
