import { useCallback, useRef, useState } from "react";
import {
  AppDialog,
  type AppDialogState,
  type ConfirmCheckResult,
} from "./AppDialog";

export function useDialog() {
  const [state, setState] = useState<AppDialogState | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  const prompt = useCallback(
    (title: string, defaultValue = "", message?: string) =>
      new Promise<string | null>((resolve) => {
        setState({
          mode: "prompt",
          title,
          message,
          defaultValue,
          resolve: (value) => {
            setState(null);
            resolve(value);
          },
        });
      }),
    [],
  );

  const confirm = useCallback(
    (
      message: string,
      opts?: {
        title?: string;
        confirmLabel?: string;
        cancelLabel?: string;
        danger?: boolean;
      },
    ) =>
      new Promise<boolean>((resolve) => {
        setState({
          mode: "confirm",
          title: opts?.title ?? "Confirm",
          message,
          confirmLabel: opts?.confirmLabel,
          cancelLabel: opts?.cancelLabel,
          danger: opts?.danger ?? false,
          resolve: (value) => {
            setState(null);
            resolve(value);
          },
        });
      }),
    [],
  );

  const confirmWithCheck = useCallback(
    (
      message: string,
      opts: {
        title?: string;
        confirmLabel?: string;
        cancelLabel?: string;
        danger?: boolean;
        checkboxLabel: string;
        checkboxDefault?: boolean;
      },
    ) =>
      new Promise<ConfirmCheckResult>((resolve) => {
        setState({
          mode: "confirmCheck",
          title: opts.title ?? "Confirm",
          message,
          confirmLabel: opts.confirmLabel,
          cancelLabel: opts.cancelLabel,
          danger: opts.danger ?? false,
          checkboxLabel: opts.checkboxLabel,
          checkboxDefault: opts.checkboxDefault !== false,
          resolve: (value) => {
            setState(null);
            resolve(value);
          },
        });
      }),
    [],
  );

  const dialog = <AppDialog state={state} />;

  return { prompt, confirm, confirmWithCheck, dialog };
}
