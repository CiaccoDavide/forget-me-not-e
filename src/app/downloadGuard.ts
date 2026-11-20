/**
 * Model downloads on phones (#186): with "Download models on Wi-Fi only"
 * on (the default), a download on a metered network asks first and names
 * what will be downloaded and how big it is. The picker hides models the
 * phone's RAM can't run (ADR-0013). Desktop is unchanged.
 */

type ConfirmFn = (
  message: string,
  opts?: { title?: string; confirmLabel?: string; cancelLabel?: string },
) => Promise<boolean>;

/** Whether this download must be confirmed first. Unknown network → ask. */
export function needsMeteredConfirm(o: {
  mobile: boolean;
  wifiOnly: boolean;
  metered: boolean | null;
}): boolean {
  return o.mobile && o.wifiOnly && o.metered !== false;
}

/** Whisper sizes offered: small (835 MB peak RAM) needs a 4 GB phone. */
export function whisperSizesFor<T extends string>(
  sizes: readonly T[],
  o: { mobile: boolean; ramGb: number | null },
): T[] {
  if (!o.mobile) return [...sizes];
  return sizes.filter((s) => s !== "small" || (o.ramGb ?? 0) >= 4);
}

/** " (64 MB)" / " (1.3 GB)", or "" when the size is unknown. */
export function downloadSizeLabel(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes >= 1e9) return ` (${(bytes / 1e9).toFixed(1)} GB)`;
  return ` (${Math.round(bytes / 1e6)} MB)`;
}

let confirmFn: ConfirmFn | null = null;

/** The workspace registers its themed confirm dialog; returns unregister. */
export function setDownloadConfirm(fn: ConfirmFn): () => void {
  confirmFn = fn;
  return () => {
    if (confirmFn === fn) confirmFn = null;
  };
}

/** The workspace's themed confirm (false when no workspace is mounted). */
export function workspaceConfirm(
  message: string,
  opts?: { title?: string; confirmLabel?: string; cancelLabel?: string },
): Promise<boolean> {
  return confirmFn ? confirmFn(message, opts) : Promise.resolve(false);
}

function meteredNow(): boolean | null {
  try {
    const bridge = window.FmnAndroid as { isMeteredNetwork?: () => boolean } | undefined;
    return bridge?.isMeteredNetwork ? bridge.isMeteredNetwork() : null;
  } catch {
    return null;
  }
}

/**
 * Call right before a model download starts. Resolves to go ahead; throws
 * (with a readable message) when the user would rather wait for Wi-Fi.
 */
export async function guardModelDownload(what: string, sizeBytes?: number | null): Promise<void> {
  const [{ isMobilePlatform }, { getAppConfig }, { t }] = await Promise.all([
    import("./platform"),
    import("./config"),
    import("../i18n"),
  ]);
  const mobile = isMobilePlatform();
  if (!mobile) return;
  const cfg = await getAppConfig().catch(() => null);
  const wifiOnly = cfg?.modelsWifiOnly !== false;
  if (!needsMeteredConfirm({ mobile, wifiOnly, metered: meteredNow() })) return;
  const ok = confirmFn
    ? await confirmFn(t("downloads.meteredConfirm", { what, size: downloadSizeLabel(sizeBytes) }), {
        title: t("downloads.meteredTitle"),
        confirmLabel: t("downloads.downloadAnyway"),
        cancelLabel: t("downloads.waitForWifi"),
      })
    : false;
  if (!ok) throw new Error(t("downloads.waitingForWifi"));
}
