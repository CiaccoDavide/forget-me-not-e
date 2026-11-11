/**
 * OS-scheduled notifications for mobile (#143).
 * Desktop keeps the in-app poll loop; Schedule.* is mobile-only in the plugin.
 */
import {
  cancel,
  createChannel,
  Importance,
  isPermissionGranted,
  requestPermission,
  Schedule,
  sendNotification,
  Visibility,
} from "@tauri-apps/plugin-notification";
import { listAlarms } from "../alarms/api";
import { parseEvents } from "../events/parse";
import { t } from "../i18n";
import { hasCapability } from "../app/platform";
import { localVault } from "../vault/api";
import { isQuietHours } from "./notifications";
import {
  notificationIdFor,
  planAlarmNotifications,
  planDueTaskNotifications,
  planEventNotifications,
} from "./schedulePlan";
import { scanVaultTasks, upcomingIncomplete } from "./scan";

async function ensurePermission(): Promise<boolean> {
  let granted = await isPermissionGranted();
  if (!granted) {
    const permission = await requestPermission();
    granted = permission === "granted";
  }
  return granted;
}

export const NOTIFICATION_CHANNELS = [
  {
    id: "fmn-tasks",
    nameKey: "notifications.channelTasks",
    descriptionKey: "notifications.channelTasksHelp",
  },
  {
    id: "fmn-events",
    nameKey: "notifications.channelEvents",
    descriptionKey: "notifications.channelEventsHelp",
  },
  {
    id: "fmn-alarms",
    nameKey: "notifications.channelAlarms",
    descriptionKey: "notifications.channelAlarmsHelp",
  },
  {
    id: "fmn-focus",
    nameKey: "notifications.channelFocus",
    descriptionKey: "notifications.channelFocusHelp",
  },
] as const;

let channelsReady = false;
let lastScheduledIds: number[] = [];
let focusScheduledId: number | null = null;

/** Mobile builds expose scheduledNotifications and no backgroundAgent. */
export function usesOsScheduledNotifications(): boolean {
  return (
    hasCapability("scheduledNotifications") && !hasCapability("backgroundAgent")
  );
}

export async function ensureNotificationChannels(): Promise<void> {
  if (channelsReady || !usesOsScheduledNotifications()) return;
  for (const ch of NOTIFICATION_CHANNELS) {
    try {
      await createChannel({
        id: ch.id,
        name: t(ch.nameKey),
        description: t(ch.descriptionKey),
        importance: Importance.Default,
        visibility: Visibility.Private,
        sound: "default",
      });
    } catch {
      /* channel may already exist / desktop stub */
    }
  }
  channelsReady = true;
}

async function scanVaultEvents() {
  const notes = await localVault.listNotes();
  const events = [];
  for (const note of notes) {
    try {
      const body = await localVault.readNote(note.path);
      events.push(...parseEvents(body, note.path));
    } catch {
      /* skip */
    }
  }
  return events;
}

/**
 * Cancel previously scheduled FMN alerts and schedule the next batch
 * (tasks + events + alarms) from the open vault. No-op on desktop /
 * when permission denied.
 */
export async function rescheduleDueTaskNotifications(): Promise<number> {
  if (!usesOsScheduledNotifications()) return 0;

  const granted = await ensurePermission();
  if (!granted) return 0;

  await ensureNotificationChannels();

  if (lastScheduledIds.length > 0) {
    try {
      await cancel(lastScheduledIds);
    } catch {
      /* best effort */
    }
    lastScheduledIds = [];
  }

  const now = new Date();
  const ids: number[] = [];

  const tasks = upcomingIncomplete(await scanVaultTasks());
  for (const item of planDueTaskNotifications(tasks, now)) {
    if (isQuietHours(now) && item.titleKey === "notifications.overdueTask") {
      continue;
    }
    const id = notificationIdFor(item.key);
    const body = `${item.label || t("notifications.untitledTask")} · ${item.dueIso}${
      item.notePath ? ` (${item.notePath})` : ""
    }`;
    try {
      sendNotification({
        id,
        channelId: "fmn-tasks",
        title: t(item.titleKey),
        body,
        schedule: Schedule.at(item.fireAt, false, true),
        autoCancel: true,
        extra: item.notePath
          ? {
              notePath: item.notePath,
              lineIndex: String(item.lineIndex),
            }
          : undefined,
      });
      ids.push(id);
    } catch {
      /* skip */
    }
  }

  try {
    for (const item of planEventNotifications(await scanVaultEvents(), now)) {
      if (isQuietHours(now)) continue;
      const id = notificationIdFor(item.key);
      const body = `${item.label || t("common.event")} · ${item.startIso}${
        item.notePath ? ` (${item.notePath})` : ""
      }`;
      try {
        sendNotification({
          id,
          channelId: "fmn-events",
          title: t(item.titleKey),
          body,
          schedule: Schedule.at(item.fireAt, false, true),
          autoCancel: true,
          extra: item.notePath
            ? {
                notePath: item.notePath,
                lineIndex: String(item.lineIndex),
              }
            : undefined,
        });
        ids.push(id);
      } catch {
        /* skip */
      }
    }
  } catch {
    /* event scan optional */
  }

  try {
    for (const item of planAlarmNotifications(await listAlarms(), now)) {
      if (isQuietHours(now)) continue;
      const id = notificationIdFor(item.key);
      try {
        sendNotification({
          id,
          channelId: "fmn-alarms",
          title: t(item.titleKey),
          body: `${item.label || t("notifications.alarm")} · ${item.at}`,
          schedule: Schedule.at(item.fireAt, false, true),
          autoCancel: true,
          extra: { alarmId: item.alarmId },
        });
        ids.push(id);
      } catch {
        /* skip */
      }
    }
  } catch {
    /* alarms optional */
  }

  lastScheduledIds = ids;
  return ids.length;
}

/** Schedule (or clear) the Focus phase-end OS notification (#143). */
export async function scheduleFocusPhaseEnd(opts: {
  endAtMs: number | null;
  label: string;
  notePath?: string | null;
}): Promise<void> {
  if (!usesOsScheduledNotifications()) return;
  if (focusScheduledId != null) {
    try {
      await cancel([focusScheduledId]);
    } catch {
      /* ignore */
    }
    focusScheduledId = null;
  }
  if (opts.endAtMs == null || opts.endAtMs <= Date.now()) return;
  if (isQuietHours()) return;
  const granted = await ensurePermission();
  if (!granted) return;
  await ensureNotificationChannels();
  const id = notificationIdFor(`focus|${opts.endAtMs}|${opts.label}`);
  try {
    sendNotification({
      id,
      channelId: "fmn-focus",
      title: t("notifications.phaseComplete"),
      body: opts.label,
      schedule: Schedule.at(new Date(opts.endAtMs), false, true),
      autoCancel: true,
      extra: opts.notePath
        ? { notePath: opts.notePath, lineIndex: "" }
        : undefined,
    });
    focusScheduledId = id;
  } catch {
    /* ignore */
  }
}

export function resetScheduledNotificationIds(): void {
  lastScheduledIds = [];
  focusScheduledId = null;
  channelsReady = false;
}
