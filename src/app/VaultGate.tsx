import { open } from "@tauri-apps/plugin-dialog";
import { useEffect, useState } from "react";
import {
  createVault,
  getLastVault,
  getRecentVaults,
  openVault,
  removeRecentVault,
} from "../vault/api";

type Props = {
  onOpened: (path: string) => void;
};

function shortLabel(path: string): string {
  const parts = path.replace(/\\/g, "/").split("/").filter(Boolean);
  return parts[parts.length - 1] || path;
}

export function VaultGate({ onOpened }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [hasLast, setHasLast] = useState(false);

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

  const handleOpen = () =>
    run(async () => {
      const selected = await open({
        directory: true,
        multiple: false,
        title: "Open vault folder",
      });
      if (!selected || Array.isArray(selected)) {
        throw new Error("No folder selected");
      }
      return openVault(selected);
    });

  const handleCreate = () =>
    run(async () => {
      const selected = await open({
        directory: true,
        multiple: false,
        title: "Choose folder for new vault",
      });
      if (!selected || Array.isArray(selected)) {
        throw new Error("No folder selected");
      }
      return createVault(selected);
    });

  const handleResume = () =>
    run(async () => {
      const last = await getLastVault();
      if (!last) throw new Error("No previous vault found");
      return openVault(last);
    });

  return (
    <div className="vault-gate">
      <div className="panel vault-gate-card">
        <div>
          <div className="brand-mark">
            Take me <span>note</span>
          </div>
          <h1>Your local vault</h1>
          <p>
            Notes are Markdown files on disk. Images live in{" "}
            <span className="mono">media/</span>. Open a folder or create a new
            vault to begin.
          </p>
        </div>

        {recent.length > 0 && (
          <div className="recent-vault-list gate-recent">
            <div className="insight-chart-title">Recent vaults</div>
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
                <button
                  type="button"
                  className="btn btn-ghost"
                  title="Remove from recent"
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
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="vault-gate-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={handleOpen}
          >
            Open vault
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={handleCreate}
          >
            Create vault
          </button>
          {hasLast && recent.length === 0 && (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              onClick={handleResume}
            >
              Resume last vault
            </button>
          )}
        </div>

        {error && <div className="vault-gate-error">{error}</div>}
      </div>
    </div>
  );
}
