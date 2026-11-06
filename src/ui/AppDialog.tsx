import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFocusTrap } from "./useFocusTrap";

export type ConfirmCheckResult = { ok: boolean; checked: boolean };

export type AppDialogState =
  | {
      mode: "prompt";
      title: string;
      message?: string;
      defaultValue: string;
      confirmLabel?: string;
      resolve: (value: string | null) => void;
    }
  | {
      mode: "confirm";
      title: string;
      message: string;
      confirmLabel?: string;
      cancelLabel?: string;
      danger?: boolean;
      resolve: (value: boolean) => void;
    }
  | {
      mode: "confirmCheck";
      title: string;
      message: string;
      confirmLabel?: string;
      cancelLabel?: string;
      danger?: boolean;
      checkboxLabel: string;
      checkboxDefault: boolean;
      resolve: (value: ConfirmCheckResult) => void;
    };

type Props = {
  state: AppDialogState | null;
};

export function AppDialog({ state }: Props) {
  const { t } = useTranslation();
  const [value, setValue] = useState("");
  const [checked, setChecked] = useState(true);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const confirmBtnRef = useRef<HTMLButtonElement>(null);
  useFocusTrap(panelRef, !!state);

  useEffect(() => {
    if (!state) return;
    if (state.mode === "prompt") {
      setValue(state.defaultValue);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    } else {
      if (state.mode === "confirmCheck") {
        setChecked(state.checkboxDefault);
      }
      requestAnimationFrame(() => confirmBtnRef.current?.focus());
    }
  }, [state]);

  useEffect(() => {
    if (!state) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (state.mode === "prompt") state.resolve(null);
        else if (state.mode === "confirmCheck") {
          state.resolve({ ok: false, checked });
        } else state.resolve(false);
      }
      if (
        (state.mode === "confirm" || state.mode === "confirmCheck") &&
        e.key === "Enter"
      ) {
        e.preventDefault();
        e.stopPropagation();
        if (state.mode === "confirmCheck") {
          state.resolve({ ok: true, checked });
        } else {
          state.resolve(true);
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [state, checked]);

  if (!state) return null;

  const cancel = () => {
    if (state.mode === "prompt") state.resolve(null);
    else if (state.mode === "confirmCheck") {
      state.resolve({ ok: false, checked });
    } else state.resolve(false);
  };

  const submit = () => {
    if (state.mode === "prompt") {
      const trimmed = value.trim();
      state.resolve(trimmed ? value : null);
    } else if (state.mode === "confirmCheck") {
      state.resolve({ ok: true, checked });
    } else {
      state.resolve(true);
    }
  };

  const titleId = "app-dialog-title";

  return (
    <div
      className="palette-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) cancel();
      }}
    >
      <div
        ref={panelRef}
        className="palette-panel app-dialog-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="insight-chart-title" id={titleId}>
          {state.title}
        </div>
        {state.message && (
          <p className="app-dialog-message muted">{state.message}</p>
        )}
        {state.mode === "prompt" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <input
              ref={inputRef}
              className="field palette-input"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              spellCheck={false}
            />
            <div className="app-dialog-actions">
              <button type="button" className="btn btn-ghost" onClick={cancel}>
                {t("common.cancel")}
              </button>
              <button type="submit" className="btn btn-primary">
                {state.confirmLabel ?? t("common.ok")}
              </button>
            </div>
          </form>
        ) : (
          <>
            {state.mode === "confirmCheck" && (
              <label className="sync-check" style={{ margin: "0.55rem 0" }}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => setChecked(e.target.checked)}
                />
                {state.checkboxLabel}
              </label>
            )}
            <div className="app-dialog-actions">
              <button type="button" className="btn btn-ghost" onClick={cancel}>
                {state.cancelLabel ?? t("common.cancel")}
              </button>
              <button
                type="button"
                ref={confirmBtnRef}
                className={`btn ${state.danger ? "btn-danger" : "btn-primary"}`}
                onClick={submit}
              >
                {state.confirmLabel ??
                  (state.danger ? t("common.delete") : t("common.confirm"))}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
