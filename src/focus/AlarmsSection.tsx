import { Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  deleteAlarm,
  listAlarms,
  upsertAlarm,
  type Alarm,
} from "../alarms/api";
import { IconBtn } from "../ui/IconBtn";
import { ensureNotificationPermission } from "../tasks/notifications";

type Props = {
  onStatus: (msg: string) => void;
};

export function AlarmsSection({ onStatus }: Props) {
  const { t } = useTranslation();
  const [alarms, setAlarms] = useState<Alarm[]>([]);
  const [alarmDate, setAlarmDate] = useState("");
  const [alarmTime, setAlarmTime] = useState("09:00");
  const [alarmLabel, setAlarmLabel] = useState("");

  const refresh = useCallback(() => {
    void listAlarms()
      .then(setAlarms)
      .catch(() => setAlarms([]));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <details className="details-block focus-alarms">
      <summary>{t("focus.alarms")}</summary>
      <div className="details-block-body">
        <p className="tmn-help muted tmn-m-0">
          {t("focus.alarmsHelp")}
        </p>
        <div className="tmn-form-row tmn-row-wrap tmn-gap-sm">
          <input
            className="field"
            type="date"
            value={alarmDate}
            onChange={(e) => setAlarmDate(e.target.value)}
            aria-label={t("focus.alarmDate")}
          />
          <input
            className="field"
            type="time"
            value={alarmTime}
            onChange={(e) => setAlarmTime(e.target.value)}
            aria-label={t("focus.alarmTime")}
          />
          <input
            className="field tmn-flex-1 tmn-min-w-8"
            placeholder={t("common.label")}
            value={alarmLabel}
            onChange={(e) => setAlarmLabel(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              if (!alarmDate || !alarmTime || !alarmLabel.trim()) {
                onStatus(t("focus.alarmNeedsFields"));
                return;
              }
              const at = `${alarmDate} ${alarmTime}`;
              // In context: this alarm will notify (#202).
              void ensureNotificationPermission();
              void upsertAlarm({ at, label: alarmLabel.trim() })
                .then(() => {
                  setAlarmLabel("");
                  onStatus(t("focus.alarmScheduled"));
                  refresh();
                })
                .catch((e) =>
                  onStatus(e instanceof Error ? e.message : String(e)),
                );
            }}
          >
            {t("common.add")}
          </button>
        </div>
        <ul className="calendar-task-list">
          {alarms.filter((a) => !a.fired).length === 0 ? (
            <li className="muted">{t("focus.noUpcomingAlarms")}</li>
          ) : (
            alarms
              .filter((a) => !a.fired)
              .map((a) => (
                <li key={a.id} className="tmn-form-row tmn-gap">
                  <span className="mono muted">{a.at}</span>
                  <span className="tmn-flex-1">{a.label}</span>
                  <IconBtn
                    icon={Trash2}
                    title={t("focus.deleteAlarm")}
                    danger
                    onClick={() => {
                      void deleteAlarm(a.id)
                        .then(() => refresh())
                        .catch((e) =>
                          onStatus(
                            e instanceof Error ? e.message : String(e),
                          ),
                        );
                    }}
                  />
                </li>
              ))
          )}
        </ul>
      </div>
    </details>
  );
}
