import { open } from "@tauri-apps/plugin-dialog";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFocusTrap } from "../ui/useFocusTrap";
import { getRecentVaults, removeRecentVault } from "../vault/api";

type Props = {
  currentPath: string;
  onSwitch: (path: string) => void;
  onClose: () => void;
};

function shortLabel(path: string): string {
  const parts = path.replace(/\\/g, "/").split("/").filter(Boolean);
  return parts[parts.length - 1] || path;
}

export function VaultSwitcher({ currentPath, onSwitch, onClose }: Props) {
  const { t } = useTranslation();
  const [recent, setRecent] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  useFocusTrap(panelRef);

  const refresh = async () => {
    const list = await getRecentVaults();
    setRecent(list);
  };

  useEffect(() => {
    void refresh().catch((e) =>
      setError(e instanceof Error ? e.message : String(e)),
    );
    closeBtnRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const pickOther = async () => {
    setBusy(true);
    setError(null);
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: t("vault.openFolder"),
      });
      if (!selected || Array.isArray(selected)) return;
      onSwitch(selected);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="palette-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="palette-panel shortcuts-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="vault-switcher-title"
        tabIndex={-1}
      >
        <div className="shortcuts-header">
          <div className="insight-chart-title" id="vault-switcher-title">
            {t("vault.switchVault")}
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="btn btn-ghost"
            onClick={onClose}
          >
            {t("common.close")}
          </button>
        </div>
        <p className="muted shortcuts-hint">{t("vault.switchVaultHint")}</p>
        <div className="recent-vault-list">
          {recent.map((path) => {
            const active = path === currentPath;
            return (
              <div
                key={path}
                className={`recent-vault-row${active ? " active" : ""}`}
              >
                <button
                  type="button"
                  className="recent-vault-open"
                  disabled={busy || active}
                  onClick={() => onSwitch(path)}
                  title={path}
                >
                  <span className="recent-vault-name">{shortLabel(path)}</span>
                  <span className="recent-vault-path muted mono">{path}</span>
                </button>
                {!active && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    title={t("vault.removeRecent")}
                    disabled={busy}
                    onClick={() => {
                      void removeRecentVault(path)
                        .then(refresh)
                        .catch((e) =>
                          setError(e instanceof Error ? e.message : String(e)),
                        );
                    }}
                  >
                    ×
                  </button>
                )}
              </div>
            );
          })}
          {recent.length === 0 && (
            <div className="muted" style={{ fontSize: "0.85rem" }}>
              {t("vault.noRecentVaultsYet")}
            </div>
          )}
        </div>
        <button
          type="button"
          className="btn"
          style={{ marginTop: "0.75rem" }}
          disabled={busy}
          onClick={() => void pickOther()}
        >
          {t("common.browse")}
        </button>
        {error && <div className="sync-error" style={{ marginTop: "0.55rem" }}>{error}</div>}
      </div>
    </div>
  );
}
