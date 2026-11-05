import { invoke } from "@tauri-apps/api/core";

export type Alarm = {
  id: string;
  at: string;
  label: string;
  fired: boolean;
};

export function listAlarms(): Promise<Alarm[]> {
  return invoke("list_alarms");
}

export function upsertAlarm(opts: {
  at: string;
  label: string;
  id?: string | null;
}): Promise<Alarm> {
  return invoke("upsert_alarm", {
    at: opts.at,
    label: opts.label,
    id: opts.id ?? null,
  });
}

export function deleteAlarm(id: string): Promise<void> {
  return invoke("delete_alarm", { id });
}

export function markAlarmFired(id: string): Promise<void> {
  return invoke("mark_alarm_fired", { id });
}

export function dueAlarms(): Promise<Alarm[]> {
  return invoke("due_alarms");
}
