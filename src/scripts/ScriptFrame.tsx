import { useMemo } from "react";
import { buildSrcdoc } from "./buildSrcdoc";
import type { ScriptKind } from "./parse";

type Props = {
  kind: ScriptKind;
  code: string;
  height: number;
};

export function ScriptFrame({ kind, code, height }: Props) {
  // Rebuild srcdoc when code/kind change; clearing happens when React unmounts the iframe.
  const srcdoc = useMemo(() => buildSrcdoc(kind, code), [kind, code]);
  const label = kind === "tmn-three" ? "THREE" : "SCRIPT";

  return (
    <div className="script-frame" style={{ height }}>
      <div className="script-frame-label">{label}</div>
      <iframe
        className="script-frame-iframe"
        title={`${label} block`}
        sandbox="allow-scripts"
        srcDoc={srcdoc}
        // No allow-same-origin: opaque origin, no parent/Tauri/vault access.
      />
    </div>
  );
}
