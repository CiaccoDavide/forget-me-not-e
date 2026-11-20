/**
 * Notification permission, asked once and in context (#202).
 *
 * - `has()` only checks; background work (reminder polls, OS schedules)
 *   uses it and never shows a dialog.
 * - `request()` is for moments the user is setting up a reminder (due or
 *   event date picker, a new alarm, starting a Focus timer). It asks at
 *   most once per device; after "Don't allow" it stays quiet.
 * - `request({ explicit: true })` is the Settings button: the user asked.
 * Concurrent requests share one system dialog.
 */
export type PermissionDeps = {
  isGranted(): Promise<boolean>;
  request(): Promise<string>;
  wasAsked(): boolean;
  markAsked(): void;
};

export function createNotificationPermission(deps: PermissionDeps) {
  let inFlight: Promise<boolean> | null = null;

  const has = async (): Promise<boolean> => {
    try {
      return await deps.isGranted();
    } catch {
      return false;
    }
  };

  const request = async (opts: { explicit?: boolean } = {}): Promise<boolean> => {
    if (await has()) return true;
    // Join a dialog that is already showing before the "asked" check.
    if (inFlight) return inFlight;
    if (!opts.explicit && deps.wasAsked()) return false;
    deps.markAsked();
    inFlight = deps
      .request()
      .then((answer) => answer === "granted")
      .catch(() => false)
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  };

  return { has, request };
}
