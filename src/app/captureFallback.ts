/**
 * Quick capture reads the clipboard natively; when it's empty or the
 * platform has no clipboard API (Android, `arboard` is desktop-only), ask
 * for the text instead of failing with "not available on this device" (#193).
 */
const UNAVAILABLE = /not available on this platform/i;

export function shouldPromptForCapture(message: string, clipboardEmptyText: string): boolean {
  if (!message) return false;
  return message.includes(clipboardEmptyText) || UNAVAILABLE.test(message);
}
