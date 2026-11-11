/**
 * Mobile / background lifecycle (#138 / #143): flush saves when the app is
 * hidden, refresh OS notification schedules, and ask the workspace to re-scan
 * the vault when it becomes visible again (Android has no notify watcher yet).
 */
import { flushPendingSaves } from "./flushOnQuit";

export const VAULT_RESUME_EVENT = "fmn-vault-resume";
/** Workspace listens and reschedules due-task OS notifications (#143). */
export const SCHEDULE_NOTIFICATIONS_EVENT = "fmn-schedule-notifications";

export function startLifecycleListeners(): () => void {
  const onHide = () => {
    void flushPendingSaves();
    window.dispatchEvent(new Event(SCHEDULE_NOTIFICATIONS_EVENT));
  };
  const onShow = () => {
    window.dispatchEvent(new Event(VAULT_RESUME_EVENT));
  };
  const onVisibility = () => {
    if (document.visibilityState === "hidden") onHide();
    else onShow();
  };
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", onHide);
  return () => {
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", onHide);
  };
}
