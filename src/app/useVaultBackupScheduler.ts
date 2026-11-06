import { useEffect, useRef } from "react";
import { getAppConfig, runVaultBackup } from "./config";

const CHECK_MS = 5 * 60 * 1000;

/** While the app runs (incl. tray), write timed vault zips into the backup folder. */
export function useVaultBackupScheduler(vaultOpen: boolean) {
  const running = useRef(false);

  useEffect(() => {
    if (!vaultOpen) return;

    const tick = async () => {
      if (running.current) return;
      try {
        const cfg = await getAppConfig();
        if (!cfg.backupEnabled || !cfg.backupFolder) return;
        const intervalMs = cfg.backupIntervalHours * 60 * 60 * 1000;
        const last = cfg.backupLastAtMs ?? 0;
        if (Date.now() - last < intervalMs) return;
        running.current = true;
        await runVaultBackup({
          folder: cfg.backupFolder,
          retain: cfg.backupRetain,
        });
      } catch {
        // Soft-fail: folder missing / vault busy / zip error.
      } finally {
        running.current = false;
      }
    };

    void tick();
    const id = window.setInterval(() => void tick(), CHECK_MS);
    return () => window.clearInterval(id);
  }, [vaultOpen]);
}
