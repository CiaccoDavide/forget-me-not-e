/**
 * Map raw backend / OS error text to a short localized message (#58).
 * Unknown errors pass through unchanged; known ones keep the raw text as
 * `details` so it's still available (e.g. for bug reports).
 */
type T = (key: string) => string;

const RULES: Array<[RegExp, string]> = [
  [/not available on this platform/i, "errors.unsupported"],
  [/git not found on PATH/i, "errors.gitMissing"],
  [/timed out/i, "errors.timedOut"],
  [/permission denied|os error 13|EACCES|EPERM/i, "errors.permissionDenied"],
  [/no space left|os error 28|ENOSPC|disk full/i, "errors.diskFull"],
  [/no such file|os error 2\b|ENOENT|cannot find the (file|path)/i, "errors.notFound"],
  [/error sending request|dns error|network is unreachable|could not resolve host|connection refused/i, "errors.offline"],
];

export function friendlyError(raw: string, t: T): { message: string; details: string | null } {
  for (const [re, key] of RULES) {
    if (re.test(raw)) return { message: t(key), details: raw };
  }
  return { message: raw, details: null };
}
