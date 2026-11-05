import { useEffect, useState } from "react";
import { applyPlatformDataset } from "./app/platform";
import { VaultGate } from "./app/VaultGate";
import { Workspace } from "./app/Workspace";
import { AmbientShader } from "./ui/AmbientShader";
import "./ui/fonts.css";
import "./ui/tokens.css";
import "./ui/shell.css";

export default function App() {
  const [vaultPath, setVaultPath] = useState<string | null>(null);
  const [osReady, setOsReady] = useState(false);

  useEffect(() => {
    void applyPlatformDataset()
      .catch(() => {
        document.documentElement.dataset.os = "unknown";
      })
      .finally(() => setOsReady(true));
  }, []);

  if (!osReady) {
    return null;
  }

  return (
    <div className="app-shell">
      <div className="titlebar-drag" data-tauri-drag-region />
      <AmbientShader />
      <div className="app-shell-content">
        {vaultPath ? (
          <Workspace
            vaultPath={vaultPath}
            onCloseVault={() => setVaultPath(null)}
          />
        ) : (
          <VaultGate onOpened={setVaultPath} />
        )}
      </div>
    </div>
  );
}
