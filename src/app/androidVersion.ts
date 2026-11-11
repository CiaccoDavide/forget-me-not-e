/**
 * Android versionCode derived from the desktop semver (#150).
 * Matches what Tauri writes into `gen/android/app/tauri.properties`
 * (`major * 1_000_000 + minor * 1_000 + patch` for 1.46.0 → 1046000).
 */
export function androidVersionCode(semver: string): number {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(semver.trim());
  if (!m) throw new Error(`Invalid semver for Android versionCode: ${semver}`);
  const major = Number(m[1]);
  const minor = Number(m[2]);
  const patch = Number(m[3]);
  if (![major, minor, patch].every((n) => Number.isInteger(n) && n >= 0 && n < 1000)) {
    throw new Error(`Semver parts out of range for Android versionCode: ${semver}`);
  }
  return major * 1_000_000 + minor * 1_000 + patch;
}

/** applicationId — same as desktop `tauri.conf.json` identifier (no `.android` suffix). */
export const ANDROID_APPLICATION_ID = "com.davidecondense.forgetmenote";
