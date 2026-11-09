import { Component, type ErrorInfo, type ReactNode } from "react";
import { flushPendingSaves } from "../app/flushOnQuit";
import { t } from "../i18n";

type Props = {
  children: ReactNode;
  /** Short name of the area, shown in the card and in copied details. */
  area: string;
  /** Any change (e.g. switching note or panel) clears the error. */
  resetKeys?: readonly unknown[];
  /** Smaller inline card (e.g. inside the preview pane). */
  compact?: boolean;
};

type State = { error: Error | null; componentStack: string };

function keysChanged(a: readonly unknown[] = [], b: readonly unknown[] = []): boolean {
  return a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]));
}

/**
 * Catches render errors so one broken block or panel doesn't blank the whole
 * window (#49). Pending edits are saved before the recovery card shows.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, componentStack: "" };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[${this.props.area}] render error`, error, info.componentStack);
    this.setState({ componentStack: info.componentStack ?? "" });
    void flushPendingSaves();
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && keysChanged(prev.resetKeys, this.props.resetKeys)) {
      this.reset();
    }
  }

  reset = () => this.setState({ error: null, componentStack: "" });

  copyDetails = () => {
    const { error, componentStack } = this.state;
    const text = `${this.props.area}: ${error?.stack ?? String(error)}\n${componentStack}`;
    void navigator.clipboard?.writeText(text).catch(() => {});
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div
        role="alert"
        className={`error-boundary${this.props.compact ? " error-boundary--compact" : ""}`}
      >
        <strong>{t("errors.panelCrashed")}</strong>
        <p className="error-boundary-message">{error.message || String(error)}</p>
        <p className="error-boundary-hint">{t("errors.panelCrashedHint")}</p>
        <div className="error-boundary-actions">
          <button type="button" className="btn" onClick={this.reset}>
            {t("errors.tryAgain")}
          </button>
          <button type="button" className="btn" onClick={this.copyDetails}>
            {t("errors.copyDetails")}
          </button>
        </div>
      </div>
    );
  }
}
