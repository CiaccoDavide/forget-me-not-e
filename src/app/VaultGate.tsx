import { open } from "@tauri-apps/plugin-dialog";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { BrandMark } from "../ui/BrandMark";
import { IconBtn } from "../ui/IconBtn";
import {
  createManagedVault,
  createVault,
  deleteManagedVault,
  getLastVault,
  getRecentVaults,
  importManagedVaultZip,
  listManagedVaults,
  type ManagedVault,
  openManagedVault,
  openVault,
  removeRecentVault,
} from "../vault/api";
import { pickOpenPath } from "./pickFile";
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
  const [managed, setManaged] = useState<ManagedVault[]>([]);
  const [newName, setNewName] = useState("");
  const canPickFolder = hasCapability("folderPicker");

  const refreshLists = async () => {
    const [list, last] = await Promise.all([
      getRecentVaults(),
      getLastVault(),
    ]);
    setRecent(list);
    setHasLast(Boolean(last));
    if (!canPickFolder) {
      setManaged(await listManagedVaults().catch(() => []));
    }
  };

  useEffect(() => {
    void refreshLists().catch(() => {
      /* ignore */
    });
  }, [canPickFolder]);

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

  const handleOpen = () =>
    run(async () => {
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

  const handleCreateNamed = () =>
    run(async () => {
      const name = newName.trim();
      if (!name) throw new Error(t("vault.nameRequired"));
      const path = await createManagedVault(name);
      if (withStarters) {
        await seedStarterNotes();
      }
      setNewName("");
      return path;
    });

  const handleImportZip = () =>
    run(async () => {
      const name = newName.trim();
      if (!name) throw new Error(t("vault.nameRequired"));
      const source = await pickOpenPath({
        title: t("vault.importZip"),
        filters: [{ name: t("settings.zipArchive"), extensions: ["zip"] }],
      });
      if (!source) throw new Error(t("vault.noZipSelected"));
      const path = await importManagedVaultZip(name, source);
      setNewName("");
      return path;
    });

  return (
    <div className="vault-gate">
      <div className="panel vault-gate-card">
        <div>
          <BrandMark size="lg" />
          <p className="vault-gate-lead">
            {t(canPickFolder ? "vault.gateLead" : "vault.gateLeadMobile", {
              media: "media/",
            })}
          </p>
          <p className="muted tmn-mt-3 tmn-text-md">
            {canPickFolder ? t("vault.gateExplain") : t("vault.gateExplainMobile")}
          </p>
          {!canPickFolder && (
            <p
              className="muted tmn-mt-3 tmn-text-md"
              role="note">
              {t("vault.mobileUninstallWarn")}
            </p>
          )}
        </div>

        {!canPickFolder && managed.length > 0 && (
          <div className="recent-vault-list gate-recent">
            <div className="tmn-section-title">{t("vault.managedVaults")}</div>
            {managed.map((v) => (
              <div key={v.path} className="recent-vault-row">
                <button
                  type="button"
                  className="recent-vault-open"
                  disabled={busy}
                  title={v.path}
                  onClick={() => run(() => openManagedVault(v.name))}
                >
                  {/* Managed vaults live in app storage; the internal path
                      means nothing to the user (#188). */}
                  <span className="recent-vault-name">{v.name}</span>
                </button>
                <IconBtn
                  icon={X}
                  title={t("vault.deleteVault")}
                  disabled={busy}
                  onClick={() => {
                    if (!window.confirm(t("vault.deleteVaultConfirm", { name: v.name }))) {
                      return;
                    }
                    void deleteManagedVault(v.name)
                      .then(() => refreshLists())
                      .catch((e) =>
                        setError(e instanceof Error ? e.message : String(e)),
                      );
                  }}
                />
              </div>
            ))}
          </div>
        )}

        {canPickFolder && recent.length > 0 && (
          <div className="recent-vault-list gate-recent">
            <div className="tmn-section-title">{t("vault.recentVaults")}</div>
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

        <label className="tmn-check tmn-mt-2">
          <input
            type="checkbox"
            checked={withStarters}
            disabled={busy}
            onChange={(e) => setWithStarters(e.target.checked)}
          />
          {t("vault.createWithStarters")}
        </label>
        <p className="muted tmn-mt-1 tmn-text-sm">
          {t("vault.createWithStartersHelp")}
        </p>

        {!canPickFolder ? (
          <div className="tmn-grid tmn-gap-3 tmn-mt-4">
            {/* Stacked label + themed input (#204). */}
            <label className="meta-field">
              <span className="meta-label">{t("vault.vaultName")}</span>
              <input
                type="text"
                className="field"
                value={newName}
                disabled={busy}
                placeholder={t("vault.vaultNamePlaceholder")}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleCreateNamed();
                }}
              />
            </label>
            <div className="vault-gate-actions">
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || !newName.trim()}
                onClick={handleCreateNamed}
              >
                {t("vault.createNamedVault")}
              </button>
              <button
                type="button"
                className="btn"
                disabled={busy || !newName.trim()}
                onClick={handleImportZip}
              >
                {t("vault.importZip")}
              </button>
              {hasLast && (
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
            <p className="muted tmn-mt-1 tmn-text-sm">
              {t("vault.importZipHelp")}
            </p>
          </div>
        ) : (
          <div className="vault-gate-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={handleOpen}
            >
              {t("vault.openVault")}
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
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
        )}

        {error && <div className="vault-gate-error">{error}</div>}
      </div>
    </div>
  );
}
