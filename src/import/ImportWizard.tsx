import { open } from "@tauri-apps/plugin-dialog";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFocusTrap } from "../ui/useFocusTrap";
import { localVault } from "../vault/api";
import type { ImportPlan } from "./plan";
import { runImportPlan, scanImportSource, type ImportResult } from "./run";
import "./importWizard.css";

type Step = "pick" | "report" | "running" | "done";

type Props = {
  onClose: () => void;
  onImported?: () => void | Promise<void>;
};

function shortLabel(path: string): string {
  const parts = path.replace(/\\/g, "/").split("/").filter(Boolean);
  return parts[parts.length - 1] || path;
}

export function ImportWizard({ onClose, onImported }: Props) {
  const { t } = useTranslation();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  useFocusTrap(panelRef);

  const [step, setStep] = useState<Step>("pick");
  const [sourceRoot, setSourceRoot] = useState<string | null>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0, label: "" });
  const [result, setResult] = useState<ImportResult | null>(null);

  useEffect(() => {
    closeBtnRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && step !== "running") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose, step]);

  const pickSource = async () => {
    setBusy(true);
    setError(null);
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: t("import.pickSource"),
      });
      if (!selected || Array.isArray(selected)) return;
      setSourceRoot(selected);
      const existing = await localVault.listNotes();
      const nextPlan = await scanImportSource(
        selected,
        existing.map((n) => n.path),
      );
      setPlan(nextPlan);
      setStep("report");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const confirmImport = async () => {
    if (!sourceRoot || !plan) return;
    setBusy(true);
    setError(null);
    setStep("running");
    try {
      const res = await runImportPlan(sourceRoot, plan, (p) => {
        setProgress({
          done: p.done,
          total: p.total,
          label: p.label ?? p.phase,
        });
      });
      setResult(res);
      setStep("done");
      await onImported?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStep("report");
    } finally {
      setBusy(false);
    }
  };

  const sampleMoves = (plan?.moves ?? []).slice(0, 12);
  const sampleUnknowns = (plan?.unknowns ?? []).slice(0, 8);
  const sampleConflicts = (plan?.moves ?? [])
    .filter((m) => m.conflict)
    .slice(0, 8);

  return (
    <div
      className="palette-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && step !== "running") onClose();
      }}
    >
      <div
        ref={panelRef}
        className="palette-panel shortcuts-panel import-wizard-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-wizard-title"
        tabIndex={-1}
      >
        <div className="shortcuts-header">
          <div className="insight-chart-title" id="import-wizard-title">
            {t("import.title")}
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="btn btn-ghost"
            disabled={step === "running"}
            onClick={onClose}
          >
            {t("common.close")}
          </button>
        </div>
        <p className="muted shortcuts-hint">{t("import.help")}</p>

        {step === "pick" && (
          <div className="import-wizard-body">
            <p className="muted">{t("import.pickHint")}</p>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => void pickSource()}
            >
              {busy ? t("import.scanning") : t("import.pickSource")}
            </button>
          </div>
        )}

        {step === "report" && plan && sourceRoot && (
          <div className="import-wizard-body">
            <div className="import-summary">
              <div>
                <span className="muted">{t("import.source")}</span>
                <div className="mono import-path" title={sourceRoot}>
                  {shortLabel(sourceRoot)}
                </div>
              </div>
              <div>
                <span className="muted">{t("import.flavor")}</span>
                <div>{t(`import.flavor_${plan.flavor}`)}</div>
              </div>
            </div>
            <ul className="import-counts">
              <li>{t("import.countTotal", { count: plan.counts.total })}</li>
              <li>{t("import.countDaily", { count: plan.counts.daily })}</li>
              <li>{t("import.countWeekly", { count: plan.counts.weekly })}</li>
              <li>
                {t("import.countConflicts", { count: plan.counts.conflicts })}
              </li>
              <li>
                {t("import.countUnknowns", { count: plan.counts.unknowns })}
              </li>
              <li>{t("import.countMedia", { count: plan.counts.media })}</li>
            </ul>

            {sampleMoves.length > 0 && (
              <div className="import-section">
                <div className="insight-chart-title">
                  {t("import.sampleMoves")}
                </div>
                <ul className="import-list mono">
                  {sampleMoves.map((m) => (
                    <li key={m.sourcePath}>
                      <span className={m.conflict ? "muted" : ""}>
                        {m.sourcePath}
                      </span>
                      <span className="muted"> → </span>
                      <span>{m.destPath}</span>
                      {m.conflict ? (
                        <span className="muted"> ({t("import.skip")})</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {sampleConflicts.length > 0 && (
              <div className="import-section">
                <div className="insight-chart-title">
                  {t("import.conflicts")}
                </div>
                <ul className="import-list mono">
                  {sampleConflicts.map((m) => (
                    <li key={`c-${m.destPath}`}>{m.destPath}</li>
                  ))}
                </ul>
              </div>
            )}

            {sampleUnknowns.length > 0 && (
              <div className="import-section">
                <div className="insight-chart-title">
                  {t("import.unknowns")}
                </div>
                <ul className="import-list">
                  {sampleUnknowns.map((u, i) => (
                    <li key={`${u.path}-${i}`}>
                      <span className="mono">{u.path}</span>
                      <span className="muted"> — {u.detail}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <p className="muted">{t("import.confirmHint")}</p>
            <div className="import-actions">
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => {
                  setPlan(null);
                  setSourceRoot(null);
                  setStep("pick");
                }}
              >
                {t("common.back")}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || plan.counts.total === 0}
                onClick={() => void confirmImport()}
              >
                {t("import.run")}
              </button>
            </div>
          </div>
        )}

        {step === "running" && (
          <div className="import-wizard-body">
            <p>{t("import.running")}</p>
            <p className="muted mono">
              {progress.done}/{progress.total}
              {progress.label ? ` — ${progress.label}` : ""}
            </p>
            <div className="import-progress-track">
              <div
                className="import-progress-fill"
                style={{
                  width:
                    progress.total > 0
                      ? `${Math.min(100, (100 * progress.done) / progress.total)}%`
                      : "0%",
                }}
              />
            </div>
          </div>
        )}

        {step === "done" && result && (
          <div className="import-wizard-body">
            <p>{t("import.done")}</p>
            <ul className="import-counts">
              <li>
                {t("import.resultWritten", { count: result.notesWritten })}
              </li>
              <li>
                {t("import.resultSkipped", { count: result.notesSkipped })}
              </li>
              <li>
                {t("import.resultMedia", { count: result.mediaImported })}
              </li>
              {result.mediaFailed > 0 && (
                <li className="muted">
                  {t("import.resultMediaFailed", {
                    count: result.mediaFailed,
                  })}
                </li>
              )}
            </ul>
            {result.errors.length > 0 && (
              <div className="sync-error">
                {result.errors.slice(0, 5).join("\n")}
              </div>
            )}
            <button type="button" className="btn btn-primary" onClick={onClose}>
              {t("common.close")}
            </button>
          </div>
        )}

        {error && (
          <div className="sync-error" style={{ marginTop: "0.55rem" }}>
            {error}
          </div>
        )}
      </div>
    </div>
  );
}
