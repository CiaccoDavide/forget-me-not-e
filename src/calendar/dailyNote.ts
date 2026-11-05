/** Vault-relative path for a daily note (`YYYY-MM-DD` local day key). */
export function dailyNotePath(dayKey: string): string {
  return `Daily/${dayKey}.md`;
}
