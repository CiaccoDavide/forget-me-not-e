import { useTranslation } from "react-i18next";
import { hmsToMs, msToHms } from "./format";

type Props = {
  label: string;
  ms: number;
  disabled?: boolean;
  onChange: (ms: number) => void;
};

export function DurationFields({ label, ms, disabled, onChange }: Props) {
  const { t } = useTranslation();
  const { h, m, s } = msToHms(ms);

  const setPart = (part: "h" | "m" | "s", value: number) => {
    const next = { h, m, s, [part]: value };
    onChange(hmsToMs(next.h, next.m, next.s));
  };

  return (
    <label className="focus-duration">
      <span className="meta-label">{label}</span>
      <div className="focus-hms" role="group" aria-label={label}>
        <input
          className="field focus-hms-input"
          type="number"
          min={0}
          max={12}
          disabled={disabled}
          value={h}
          aria-label={t("focus.hours")}
          onChange={(e) => setPart("h", Number(e.target.value) || 0)}
        />
        <span className="focus-hms-sep" aria-hidden>
          :
        </span>
        <input
          className="field focus-hms-input"
          type="number"
          min={0}
          max={59}
          disabled={disabled}
          value={m}
          aria-label={t("focus.minutes")}
          onChange={(e) => setPart("m", Number(e.target.value) || 0)}
        />
        <span className="focus-hms-sep" aria-hidden>
          :
        </span>
        <input
          className="field focus-hms-input"
          type="number"
          min={0}
          max={59}
          disabled={disabled}
          value={s}
          aria-label={t("focus.seconds")}
          onChange={(e) => setPart("s", Number(e.target.value) || 0)}
        />
      </div>
    </label>
  );
}
