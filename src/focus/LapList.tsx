import { useTranslation } from "react-i18next";
import { formatMs } from "./format";
import type { FocusLap } from "./types";

type Props = {
  laps: FocusLap[];
  onClear: () => void;
};

export function LapList({ laps, onClear }: Props) {
  const { t } = useTranslation();
  if (laps.length === 0) {
    return (
      <p className="muted focus-laps-empty">{t("focus.noLaps")}</p>
    );
  }
  return (
    <div className="focus-laps">
      <div className="focus-laps-header">
        <span className="meta-label">{t("focus.laps")}</span>
        <button type="button" className="btn btn-ghost" onClick={onClear}>
          {t("focus.clearLaps")}
        </button>
      </div>
      <div className="focus-laps-table-wrap">
        <table className="focus-laps-table">
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">{t("focus.lapSplit")}</th>
              <th scope="col">{t("focus.lapTotal")}</th>
            </tr>
          </thead>
          <tbody>
            {[...laps].reverse().map((lap, i) => {
              const n = laps.length - i;
              return (
                <tr key={`${lap.atMs}-${n}`}>
                  <td className="mono">{n}</td>
                  <td className="mono">
                    {formatMs(lap.splitMs, { alwaysHours: true, showMs: true })}
                  </td>
                  <td className="mono">
                    {formatMs(lap.totalMs, { alwaysHours: true, showMs: true })}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
