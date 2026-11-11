import { friendlyError } from "../app/errorMessages";
import { t } from "../i18n";
import type { CrashReport } from "../vault/api";

export type ToastActionNotice = {
  id: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void | Promise<void>;
};

type Props = {
  error: string | null;
  ok: string | null;
  /** Undo / action toasts (#122). Shown as a queue when no error/crash. */
  notices?: ToastActionNotice[];
  onDismissError: () => void;
  onDismissNotice?: (id: string) => void;
  crash?: CrashReport | null;
  onOpenCrashLog?: () => void;
  onCopyCrash?: () => void;
  onDismissCrash?: () => void;
};

/**
 * Bottom-center notifications (#58 / #122): above every dialog, announced to
 * screen readers, and backend errors shown in plain words with the raw text
 * under "Details". Crash notice from a prior run (#91). Actionable Undo
 * toasts queue under ok notices.
 */
export function Toast({
  error,
  ok,
  notices = [],
  onDismissError,
  onDismissNotice,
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

  const hasNotices = notices.length > 0;
  if (!ok && !hasNotices) return null;

  return (
    <div className="app-toast-stack" aria-live="polite">
      {ok ? (
        <div className="app-toast app-toast--ok" role="status">
          {ok}
        </div>
      ) : null}
      {notices.map((n) => (
        <div
          key={n.id}
          className="app-toast app-toast--ok"
          role="status"
          onMouseEnter={(e) => {
            e.currentTarget.dataset.paused = "1";
          }}
          onMouseLeave={(e) => {
            delete e.currentTarget.dataset.paused;
          }}
          onFocusCapture={(e) => {
            e.currentTarget.dataset.paused = "1";
          }}
          onBlurCapture={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              delete e.currentTarget.dataset.paused;
            }
          }}
        >
          <span className="app-toast-text">{n.message}</span>
          {n.actionLabel && n.onAction ? (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                void Promise.resolve(n.onAction?.()).finally(() =>
                  onDismissNotice?.(n.id),
                );
              }}
            >
              {n.actionLabel}
            </button>
          ) : null}
          {onDismissNotice ? (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => onDismissNotice(n.id)}
            >
              {t("common.dismiss")}
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );
}
