/* eslint-disable @typescript-eslint/no-explicit-any */
/** Settings tab panels extracted from SettingsPanel (#81). */
import { useSettingsCtx } from "./SettingsCtx";

export function SystemTab() {
  const {
    appVersion,
    checkGithubRelease,
    compareSemver,
    ensureNotificationPermission,
    focusAmbientEnabled,
    focusMarkTaskDone,
    focusSessionLog,
    focusSoundsEnabled,
    globalQuickCapture,
    launchAgentReminders,
    notifGranted,
    onOpenNote,
    pollMinutes,
    quietEnd,
    quietStart,
    releasesRepo,
    runInBackground,
    searching,
    sectionTabLabel,
    sessions,
    setError,
    setFocusAmbientEnabled,
    setFocusMarkTaskDone,
    setFocusMarkTaskDoneState,
    setFocusSessionLog,
    setFocusSessionLogState,
    setFocusSoundPrefs,
    setFocusSoundsEnabled,
    setGithubReleasesRepo,
    setGlobalQuickCapture,
    setGlobalQuickCaptureState,
    setLaunchAgentReminders,
    setLaunchAgentRemindersState,
    setNotifGranted,
    setNotificationPrefs,
    setOkMsg,
    setPollMinutes,
    setQuietEnd,
    setQuietStart,
    setReleasesRepo,
    setRunInBackground,
    setRunInBackgroundState,
    setUpdateBusy,
    setUpdateInfo,
    show,
    t,
    updateBusy,
    updateInfo,
  } = useSettingsCtx();
  return (
    <>
        {show("background") && (
        <section className="sync-card" data-settings-section="background">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("background")}
            </div>
          )}
          <div className="insight-chart-title">{t("settings.background")}</div>
          <p className="sync-help muted">{t("settings.backgroundHelp")}</p>
          <label className="sync-check">
            <input
              type="checkbox"
              checked={runInBackground}
              onChange={(e) => {
                const enabled = e.target.checked;
                setRunInBackgroundState(enabled);
                void setRunInBackground(enabled)
                  .then(() =>
                    setOkMsg(
                      enabled
                        ? t("settings.trayModeOn")
                        : t("settings.trayModeOff"),
                    ),
                  )
                  .catch((err: any) =>
                    setError(err instanceof Error ? err.message : String(err)),
                  );
              }}
            />
            {t("settings.trayMode")}
          </label>
          <label className="sync-check settings-mt">
            <input
              type="checkbox"
              checked={globalQuickCapture}
              onChange={(e) => {
                const enabled = e.target.checked;
                setGlobalQuickCaptureState(enabled);
                void setGlobalQuickCapture(enabled)
                  .then(() =>
                    setOkMsg(
                      enabled
                        ? t("settings.globalQuickCaptureOn")
                        : t("settings.globalQuickCaptureOff"),
                    ),
                  )
                  .catch((err: any) => {
                    setGlobalQuickCaptureState(!enabled);
                    setError(
                      err instanceof Error ? err.message : String(err),
                    );
                  });
              }}
            />
            {t("settings.globalQuickCapture")}
          </label>
          <p className="sync-help muted">{t("settings.globalQuickCaptureHelp")}</p>
          <p className="sync-help muted settings-mt-xl">
            {t("settings.launchAgentHelp")}
          </p>
          <label className="sync-check">
            <input
              type="checkbox"
              checked={launchAgentReminders}
              onChange={(e) => {
                const enabled = e.target.checked;
                setLaunchAgentRemindersState(enabled);
                void setLaunchAgentReminders(enabled)
                  .then(() =>
                    setOkMsg(
                      enabled
                        ? t("settings.launchAgentOn")
                        : t("settings.launchAgentOff"),
                    ),
                  )
                  .catch((err: any) => {
                    setLaunchAgentRemindersState(!enabled);
                    setError(
                      err instanceof Error ? err.message : String(err),
                    );
                  });
              }}
            />
            {t("settings.launchAgent")}
          </label>

          <p className="sync-help muted settings-mt-xl">
            {t("settings.notificationsHelp")}
          </p>
          {notifGranted === false && (
            <div className="sync-row" style={{ marginBottom: "0.55rem" }}>
              <span className="muted" style={{ fontSize: "0.8rem" }}>
                {t("settings.notificationsOff")}
              </span>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  void ensureNotificationPermission().then((ok: any) => {
                    setNotifGranted(ok);
                    setOkMsg(
                      ok
                        ? t("settings.permissionGranted")
                        : t("settings.permissionDenied"),
                    );
                  });
                }}
              >
                {t("settings.enableNotifications")}
              </button>
            </div>
          )}
          <label className="meta-field" style={{ display: "block" }}>
            <span className="meta-label">{t("settings.pollMinutes")}</span>
            <input
              className="field"
              type="number"
              min={1}
              max={120}
              value={pollMinutes}
              onChange={(e) => setPollMinutes(Number(e.target.value) || 1)}
            />
          </label>
          <div className="sync-row settings-mt-sm">
            <label className="meta-field settings-flex-1">
              <span className="meta-label">{t("settings.quietStart")}</span>
              <input
                className="field"
                placeholder="22:00"
                value={quietStart}
                onChange={(e) => setQuietStart(e.target.value)}
                spellCheck={false}
              />
            </label>
            <label className="meta-field settings-flex-1">
              <span className="meta-label">{t("settings.quietEnd")}</span>
              <input
                className="field"
                placeholder="08:00"
                value={quietEnd}
                onChange={(e) => setQuietEnd(e.target.value)}
                spellCheck={false}
              />
            </label>
          </div>
          <div className="sync-row settings-mt">
            <button
              type="button"
              className="btn"
              onClick={() => {
                void setNotificationPrefs({
                  pollMinutes: Math.max(1, pollMinutes),
                  quietHoursStart: quietStart.trim() || null,
                  quietHoursEnd: quietEnd.trim() || null,
                })
                  .then(() => setOkMsg(t("settings.notifPrefsSaved")))
                  .catch((err: any) =>
                    setError(err instanceof Error ? err.message : String(err)),
                  );
              }}
            >
              {t("settings.saveNotifPrefs")}
            </button>
          </div>

          <label className="sync-check settings-mt-xl">
            <input
              type="checkbox"
              checked={focusSessionLog}
              onChange={(e) => {
                const enabled = e.target.checked;
                setFocusSessionLogState(enabled);
                void setFocusSessionLog(enabled)
                  .then(() =>
                    setOkMsg(
                      enabled
                        ? t("settings.focusLogOn")
                        : t("settings.focusLogOff"),
                    ),
                  )
                  .catch((err: any) => {
                    setFocusSessionLogState(!enabled);
                    setError(
                      err instanceof Error ? err.message : String(err),
                    );
                  });
              }}
            />
            {t("settings.focusLog")}
          </label>
          <div className="settings-field settings-mt-lg">
            <div className="muted" style={{ marginBottom: "0.35rem" }}>
              {t("settings.focusMarkTaskDone")}
            </div>
            <div
              className="segmented"
              role="group"
              aria-label={t("settings.focusMarkTaskDone")}
            >
              {(
                [
                  ["ask", "settings.focusMarkTaskAsk"],
                  ["always", "settings.focusMarkTaskAlways"],
                  ["never", "settings.focusMarkTaskNever"],
                ] as const
              ).map(([mode, labelKey]) => (
                <button
                  key={mode}
                  type="button"
                  className={focusMarkTaskDone === mode ? "active" : ""}
                  aria-pressed={focusMarkTaskDone === mode}
                  onClick={() => {
                    const prev = focusMarkTaskDone;
                    setFocusMarkTaskDoneState(mode);
                    void setFocusMarkTaskDone(mode)
                      .then(() => setOkMsg(t("settings.focusMarkTaskSaved")))
                      .catch((err: any) => {
                        setFocusMarkTaskDoneState(prev);
                        setError(
                          err instanceof Error ? err.message : String(err),
                        );
                      });
                  }}
                >
                  {t(labelKey)}
                </button>
              ))}
            </div>
            <p className="muted" style={{ marginTop: "0.35rem", fontSize: "0.75rem" }}>
              {t("settings.focusMarkTaskHelp")}
            </p>
          </div>
          <label className="sync-check settings-mt">
            <input
              type="checkbox"
              checked={focusSoundsEnabled}
              onChange={(e) => {
                const enabled = e.target.checked;
                setFocusSoundsEnabled(enabled);
                void setFocusSoundPrefs({
                  soundsEnabled: enabled,
                  ambientEnabled: focusAmbientEnabled,
                })
                  .then(() =>
                    setOkMsg(
                      enabled
                        ? t("settings.focusSoundsOn")
                        : t("settings.focusSoundsOff"),
                    ),
                  )
                  .catch((err: any) => {
                    setFocusSoundsEnabled(!enabled);
                    setError(
                      err instanceof Error ? err.message : String(err),
                    );
                  });
              }}
            />
            {t("settings.focusSounds")}
          </label>
          <label className="sync-check settings-mt-sm">
            <input
              type="checkbox"
              checked={focusAmbientEnabled}
              onChange={(e) => {
                const enabled = e.target.checked;
                setFocusAmbientEnabled(enabled);
                void setFocusSoundPrefs({
                  soundsEnabled: focusSoundsEnabled,
                  ambientEnabled: enabled,
                })
                  .then(() =>
                    setOkMsg(
                      enabled
                        ? t("settings.focusAmbientOn")
                        : t("settings.focusAmbientOff"),
                    ),
                  )
                  .catch((err: any) => {
                    setFocusAmbientEnabled(!enabled);
                    setError(
                      err instanceof Error ? err.message : String(err),
                    );
                  });
              }}
            />
            {t("settings.focusAmbient")}
          </label>
          {sessions.length > 0 && (
            <div className="session-log-panel">
              <div className="insight-chart-title settings-mt-xl">
                {t("settings.recentSessions")}
                <span className="muted" style={{ marginInlineStart: "0.5rem" }}>
                  {t("settings.minTotal", {
                    count: sessions.reduce(
                      (n: number, s: any) => n + s.minutes,
                      0,
                    ),
                  })}
                </span>
              </div>
              <ul className="session-log-list">
                {[...sessions].reverse().map((s, i) => (
                  <li key={`${s.ts}:${i}`} className="session-log-item">
                    <span className="mono muted">{s.ts.slice(0, 16)}</span>
                    <span>
                      {s.mode} · {s.minutes}m
                    </span>
                    {s.notePath ? (
                      onOpenNote ? (
                        <button
                          type="button"
                          className="btn btn-ghost settings-chip-mini"
                          onClick={() => onOpenNote(s.notePath!)}
                        >
                          {s.notePath}
                        </button>
                      ) : (
                        <span className="mono muted">{s.notePath}</span>
                      )
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
        )}

        {show("updates") && (
        <section className="sync-card" data-settings-section="updates">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("updates")}
            </div>
          )}
          <div className="insight-chart-title">{t("settings.updates")}</div>
          <p className="sync-help muted">{t("settings.updatesHelp")}</p>
          <label className="meta-field settings-block-mt">
            <span className="meta-label">{t("settings.updatesRepo")}</span>
            <input
              className="field mono"
              value={releasesRepo}
              onChange={(e) => setReleasesRepo(e.target.value)}
              placeholder="owner/repo"
              spellCheck={false}
            />
          </label>
          <div className="sync-row" style={{ marginTop: "0.55rem", gap: "0.4rem" }}>
            <button
              type="button"
              className="btn"
              onClick={() => {
                void setGithubReleasesRepo(releasesRepo.trim() || null)
                  .then(() => setOkMsg(t("settings.updatesRepoSaved")))
                  .catch((err: any) =>
                    setError(err instanceof Error ? err.message : String(err)),
                  );
              }}
            >
              {t("common.save")}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={updateBusy || !releasesRepo.trim()}
              onClick={() => {
                setUpdateBusy(true);
                setUpdateInfo(null);
                setError(null);
                void checkGithubRelease(releasesRepo.trim())
                  .then((info: any) => {
                    setUpdateInfo(info);
                    const latest = info.tagName.replace(/^v/i, "");
                    const current = (appVersion ?? "0.0.0").replace(/^v/i, "");
                    if (compareSemver(latest, current) > 0) {
                      setOkMsg(
                        t("settings.updatesAvailable", {
                          version: info.tagName,
                        }),
                      );
                    } else {
                      setOkMsg(t("settings.updatesCurrent"));
                    }
                  })
                  .catch((err: any) =>
                    setError(err instanceof Error ? err.message : String(err)),
                  )
                  .finally(() => setUpdateBusy(false));
              }}
            >
              {updateBusy
                ? t("settings.updatesChecking")
                : t("settings.updatesCheck")}
            </button>
          </div>
          {updateInfo?.htmlUrl ? (
            <p className="sync-help settings-mt">
              <a href={updateInfo.htmlUrl} target="_blank" rel="noreferrer">
                {updateInfo.name || updateInfo.tagName}
              </a>
            </p>
          ) : null}
        </section>
        )}
    </>
  );
}
