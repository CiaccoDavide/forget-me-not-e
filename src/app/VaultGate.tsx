import { open } from "@tauri-apps/plugin-dialog";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { BrandMark } from "../ui/BrandMark";
import { IconBtn } from "../ui/IconBtn";
import {
  createVault,
  getLastVault,
  getRecentVaults,
  openVault,
  removeRecentVault,
} from "../vault/api";
import { seedStarterNotes } from "./onboarding/starterNotes";
import { hasCapability } from "./platform";

type Props = {
  onOpened: (path: string) => void;
};

function shortLabel(path: string): string {
  const parts = path.replace(/\\/g, "/").split("/").filter(Boolean);
  return parts[parts.length - 1] || path;
}

export function VaultGate({ onOpened }: Props) {
  const { t } = useTranslation();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [hasLast, setHasLast] = useState(false);
  const [withStarters, setWithStarters] = useState(true);

  useEffect(() => {
    void (async () => {
      try {
        const [list, last] = await Promise.all([
          getRecentVaults(),
          getLastVault(),
        ]);
        setRecent(list);
        setHasLast(Boolean(last));
      } catch {
        // ignore
      }
    })();
  }, []);

  const run = async (fn: () => Promise<string>) => {
    setBusy(true);
    setError(null);
    try {
      const path = await fn();
      onOpened(path);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const canPickFolder = hasCapability("folderPicker");

  const handleOpen = () =>
    run(async () => {
      if (!canPickFolder) throw new Error(t("errors.unsupported"));
      const selected = await open({
        directory: true,
        multiple: false,
        title: t("vault.openFolder"),
      });
      if (!selected || Array.isArray(selected)) {
        throw new Error(t("vault.noFolderSelected"));
      }
      return openVault(selected);
    });

  const handleCreate = () =>
    run(async () => {
      if (!canPickFolder) throw new Error(t("errors.unsupported"));
      const selected = await open({
        directory: true,
        multiple: false,
        title: t("vault.chooseNew"),
      });
      if (!selected || Array.isArray(selected)) {
        throw new Error(t("vault.noFolderSelected"));
      }
      const path = await createVault(selected);
      if (withStarters) {
        await seedStarterNotes();
      }
      return path;
    });

  const handleResume = () =>
    run(async () => {
      const last = await getLastVault();
      if (!last) throw new Error(t("vault.noPrevious"));
      return openVault(last);
    });

  return (
    <div className="vault-gate">
      <div className="panel vault-gate-card">
        <div>
          <BrandMark size="lg" />
          <p className="vault-gate-lead">
            {t("vault.gateLead", { media: "media/" })}
          </p>
          <p className="muted" style={{ margin: "0.5rem 0 0", fontSize: "0.85rem" }}>
            {t("vault.gateExplain")}
          </p>
        </div>

        {recent.length > 0 && (
          <div className="recent-vault-list gate-recent">
            <div className="insight-chart-title">{t("vault.recentVaults")}</div>
            {recent.map((path) => (
              <div key={path} className="recent-vault-row">
                <button
                  type="button"
                  className="recent-vault-open"
                  disabled={busy}
                  title={path}
                  onClick={() => run(() => openVault(path))}
                >
                  <span className="recent-vault-name">{shortLabel(path)}</span>
                  <span className="recent-vault-path muted mono">{path}</span>
                </button>
                <IconBtn
                  icon={X}
                  title={t("vault.removeRecent")}
                  disabled={busy}
                  onClick={() => {
                    void removeRecentVault(path)
                      .then(async () => {
                        const list = await getRecentVaults();
                        setRecent(list);
                        setHasLast(list.length > 0);
                      })
                      .catch((e) =>
                        setError(e instanceof Error ? e.message : String(e)),
                      );
                  }}
                />
              </div>
            ))}
          </div>
        )}

        <label className="sync-check" style={{ marginTop: "0.35rem" }}>
          <input
            type="checkbox"
            checked={withStarters}
            disabled={busy}
            onChange={(e) => setWithStarters(e.target.checked)}
          />
          {t("vault.createWithStarters")}
        </label>
        <p className="muted" style={{ margin: "0.15rem 0 0", fontSize: "0.8rem" }}>
          {t("vault.createWithStartersHelp")}
        </p>

        {!canPickFolder && (
          <p className="muted" style={{ margin: "0 0 0.5rem", fontSize: "0.85rem" }}>
            {t("errors.unsupported")}
          </p>
        )}
        <div className="vault-gate-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !canPickFolder}
            onClick={handleOpen}
          >
            {t("vault.openVault")}
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy || !canPickFolder}
            onClick={handleCreate}
          >
            {t("vault.createVault")}
          </button>
          {hasLast && recent.length === 0 && (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              onClick={handleResume}
            >
              {t("vault.resumeLastVault")}
            </button>
          )}
        </div>

        {error && <div className="vault-gate-error">{error}</div>}
      </div>
    </div>
  );
}
