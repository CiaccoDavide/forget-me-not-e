/**
 * OS-scheduled due-task notifications for mobile (#143).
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
import { t } from "../i18n";
import { hasCapability } from "../app/platform";
import { isQuietHours } from "./notifications";
import {
  notificationIdFor,
  planDueTaskNotifications,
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

/**
 * Cancel previously scheduled FMN task alerts and schedule the next batch
 * from the open vault. No-op on desktop / when permission denied.
 */
export async function rescheduleDueTaskNotifications(): Promise<number> {
  if (!usesOsScheduledNotifications()) return 0;
  if (isQuietHours()) {
    /* Still refresh future schedules; quiet only blocks immediate overdue spam. */
  }

  const granted = await ensurePermission();
  if (!granted) return 0;

  await ensureNotificationChannels();

  if (lastScheduledIds.length > 0) {
    try {
      await cancel(lastScheduledIds);
    } catch {
      /* plugin cancelAll is flaky on some Android builds — best effort */
    }
    lastScheduledIds = [];
  }

  const tasks = upcomingIncomplete(await scanVaultTasks());
  const now = new Date();
  const planned = planDueTaskNotifications(tasks, now);
  const ids: number[] = [];

  for (const item of planned) {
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
      /* skip one bad schedule */
    }
  }

  lastScheduledIds = ids;
  return ids.length;
}

export function resetScheduledNotificationIds(): void {
  lastScheduledIds = [];
  channelsReady = false;
}
