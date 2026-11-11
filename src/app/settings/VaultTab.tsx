/* eslint-disable @typescript-eslint/no-explicit-any */
/** Settings tab panels extracted from SettingsPanel (#81). */
import { useMemo, useState } from "react";
import type { BatchExportScope } from "../../editor/batchExport";
import { BookmarkletLink } from "../../clip/BookmarkletLink";
import { hasCapability } from "../platform";
import {
  countIssues,
  groupIssuesBySeverity,
  type VaultHealthIssue,
  type VaultHealthSeverity,
} from "../../vault/vaultHealth";
import {
  DEFAULT_NOTE_TEMPLATE,
  type NoteTemplateEntry,
} from "../../vault/types";
import { useSettingsCtx } from "./SettingsCtx";

export function VaultTab() {
    const {
    absVaultPath, applyHealthReport, backupBusy, backupEnabled, backupFolder,
    backupIntervalHours, backupLastAtMs, backupRetain, batchBusy, batchExportHtmlZip,
    batchFolder, batchMode, batchTag, briefShowOnOpen, briefOnThisDay, briefRediscover,
    rolloverMode, setRolloverMode,
    rolloverLookbackDays, setRolloverLookbackDays, rolloverStyle, setRolloverStyle,
    setRolloverPrefs, captureStampFrontApp,
    captureStampSource, captureToInbox, clippingTemplateId, createStubForIssue,
    copyHealthReport, dailyTemplateId, defaultTemplateId, exportBusy,
    exportVaultZip, fixAllStubs, fixBrokenAnchors, folders, getAppConfig,
    gitEmailDraft, gitNameDraft, healthBusy, healthReport, inboxFileBacklink,
    inboxPathDraft, mediaRemoteStatus, notes, onGitIdentityChange, onNoteTemplatesChange,
    onOpenNote, open, patchSettings, pickFolderPath, pickSavePath,
    publishBusy, publishStaticSite, resolveBatchNotes, revealPath, runVaultBackup,
    runVaultHealthCheck, s3Bucket, s3Busy, s3Prefix, s3Region,
    s3Status, s3UrlBase, searching, sectionTabLabel, selectedTemplateId,
    setBackupBusy, setBackupEnabled, setBackupFolder, setBackupIntervalHours, setBackupLastAtMs,
    setBackupPrefs, setBackupRetain, setBatchBusy, setBatchFolder, setBatchMode,
    setBatchTag, setBriefPrefs, setBriefShowOnOpen, setBriefOnThisDay, setBriefRediscover,
    setCaptureStampFrontApp, setCaptureStampSource,
    setCaptureToInbox, setDefaultTemplateId, setError, setExportBusy, setGitEmailDraft,
    setGitNameDraft, setHealthBusy, setImportWizardOpen, setInboxFileBacklink, setInboxPathDraft,
    setClippingTemplateId, setDailyTemplateId, setOkMsg, setPublishBusy,
    setQuickCaptureTemplateId, setS3Bucket, setS3Busy, setS3Prefix,
    setS3Region, setS3Status, setS3UrlBase, setSelectedTemplateId, setTemplatesDraft,
    setWeeklyTemplateId, show, t, templatesDraft, quickCaptureTemplateId,
    trashDailyExtras, trashOrphanMedia, pruneStaleMeta, weeklyTemplateId,
    vaultIndex, vaultPath,
  } = useSettingsCtx();
  const [severityFilter, setSeverityFilter] = useState<
    "all" | VaultHealthSeverity
  >("all");
  const [infoOpen, setInfoOpen] = useState(false);
  const healthCounts = healthReport ? countIssues(healthReport) : null;
  const grouped = useMemo(
    () =>
      healthReport ? groupIssuesBySeverity(healthReport.issues) : null,
    [healthReport],
  );
  const visibleIssues: VaultHealthIssue[] = useMemo(() => {
    if (!healthReport) return [];
    const issues = (healthReport.issues ?? []) as VaultHealthIssue[];
    const list =
      severityFilter === "all"
        ? issues
        : issues.filter((i: VaultHealthIssue) => i.severity === severityFilter);
    // Info collapsed by default unless filtered to info or expanded.
    if (severityFilter === "all" && !infoOpen) {
      return list.filter((i: VaultHealthIssue) => i.severity !== "info");
    }
    return list;
  }, [healthReport, severityFilter, infoOpen]);
  return (
    <>
        {show("templates") && (
        <section className="sync-card" data-settings-section="templates">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("templates")}
            </div>
          )}
              <div className="insight-chart-title">
                {t("settings.noteTemplates")}
              </div>
              <p className="sync-help muted">
                {t("settings.noteTemplatesHelp")}
              </p>
              <p className="sync-help muted mono settings-mt-sm">
                {t("settings.templateVarsCheat")}
              </p>
              <div className="template-list">
                {templatesDraft.map((tmpl: any) => (
                  <div key={tmpl.id} className="template-list-row">
                    <button
                      type="button"
                      className={`btn btn-ghost${selectedTemplateId === tmpl.id ? " btn-primary" : ""}`}
                      onClick={() => setSelectedTemplateId(tmpl.id)}
                    >
                      {tmpl.name}
                      {tmpl.id === defaultTemplateId
                        ? ` · ${t("settings.defaultTemplate")}`
                        : ""}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      disabled={tmpl.id === defaultTemplateId}
                      title={t("settings.setDefaultTemplate")}
                      onClick={() => setDefaultTemplateId(tmpl.id)}
                    >
                      {t("settings.setDefaultTemplate")}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      disabled={templatesDraft.length <= 1}
                      title={t("common.delete")}
                      onClick={() => {
                        const next = templatesDraft.filter(
                          (x: any) => x.id !== tmpl.id,
                        );
                        setTemplatesDraft(next);
                        if (selectedTemplateId === tmpl.id) {
                          setSelectedTemplateId(next[0]!.id);
                        }
                        if (defaultTemplateId === tmpl.id) {
                          setDefaultTemplateId(next[0]!.id);
                        }
                      }}
                    >
                      {t("common.delete")}
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="btn settings-mt-sm"
                onClick={() => {
                  const id = `tmpl-${Date.now()}`;
                  const entry: NoteTemplateEntry = {
                    id,
                    name: t("settings.newTemplateName"),
                    body: DEFAULT_NOTE_TEMPLATE,
                  };
                  setTemplatesDraft((prev: any) => [...prev, entry]);
                  setSelectedTemplateId(id);
                }}
              >
                {t("settings.addTemplate")}
              </button>
              {(() => {
                const selected =
                  templatesDraft.find((x: any) => x.id === selectedTemplateId) ??
                  templatesDraft[0];
                if (!selected) return null;
                return (
                  <div className="settings-mt-lg">
                    <label className="field-label" htmlFor="tmpl-name">
                      {t("settings.templateName")}
                    </label>
                    <input
                      id="tmpl-name"
                      className="field"
                      value={selected.name}
                      onChange={(e) => {
                        const name = e.target.value;
                        setTemplatesDraft((prev: any) =>
                          prev.map((x: any) =>
                            x.id === selected.id ? { ...x, name } : x,
                          ),
                        );
                      }}
                      aria-label={t("settings.templateName")}
                    />
                    <label
                      className="field-label settings-block-mt-sm"
                      htmlFor="tmpl-body"
                    >
                      {t("settings.templateBody")}
                    </label>
                    <textarea
                      id="tmpl-body"
                      className="field mono"
                      rows={5}
                      value={selected.body}
                      onChange={(e) => {
                        const body = e.target.value;
                        setTemplatesDraft((prev: any) =>
                          prev.map((x: any) =>
                            x.id === selected.id ? { ...x, body } : x,
                          ),
                        );
                      }}
                      spellCheck={false}
                      placeholder={DEFAULT_NOTE_TEMPLATE}
                      style={{ width: "100%", resize: "vertical" }}
                      aria-label={t("settings.templateBody")}
                    />
                  </div>
                );
              })()}
              <div className="settings-mt-lg">
                <div className="insight-chart-title">
                  {t("settings.purposeTemplates")}
                </div>
                <p className="sync-help muted">
                  {t("settings.purposeTemplatesHelp")}
                </p>
                {(
                  [
                    [
                      "daily",
                      dailyTemplateId,
                      setDailyTemplateId,
                      "settings.purposeDaily",
                    ],
                    [
                      "weekly",
                      weeklyTemplateId,
                      setWeeklyTemplateId,
                      "settings.purposeWeekly",
                    ],
                    [
                      "quickCapture",
                      quickCaptureTemplateId,
                      setQuickCaptureTemplateId,
                      "settings.purposeQuickCapture",
                    ],
                    [
                      "clipping",
                      clippingTemplateId,
                      setClippingTemplateId,
                      "settings.purposeClipping",
                    ],
                  ] as const
                ).map(([key, value, setter, labelKey]) => (
                  <label
                    key={key}
                    className="field-label settings-block-mt-sm"
                    htmlFor={`tmpl-purpose-${key}`}
                  >
                    {t(labelKey)}
                    <select
                      id={`tmpl-purpose-${key}`}
                      className="field"
                      value={value}
                      onChange={(e) => setter(e.target.value)}
                      aria-label={t(labelKey)}
                    >
                      <option value="">
                        {t("settings.purposeUseDefault")}
                      </option>
                      {templatesDraft.map((tmpl: NoteTemplateEntry) => (
                        <option key={tmpl.id} value={tmpl.id}>
                          {tmpl.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <button
                type="button"
                className="btn settings-mt"
                onClick={() => {
                  void onNoteTemplatesChange(templatesDraft, defaultTemplateId, {
                    dailyNoteTemplateId: dailyTemplateId || null,
                    weeklyNoteTemplateId: weeklyTemplateId || null,
                    quickCaptureTemplateId: quickCaptureTemplateId || null,
                    clippingTemplateId: clippingTemplateId || null,
                  });
                  setOkMsg(t("settings.templatesSaved"));
                }}
              >
                {t("settings.saveTemplates")}
              </button>
        </section>
        )}

        {show("git") && (
        <section className="sync-card" data-settings-section="git">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("git")}
            </div>
          )}
              <div className="insight-chart-title">{t("settings.git")}</div>
              <p className="sync-help muted">{t("settings.gitHelp")}</p>
              <label className="field-label" htmlFor="git-user-name">
                {t("common.name")}
              </label>
              <input
                id="git-user-name"
                className="field"
                value={gitNameDraft}
                onChange={(e) => setGitNameDraft(e.target.value)}
                placeholder={t("common.brand")}
                aria-label={t("settings.gitUserName")}
              />
              <label className="field-label" htmlFor="git-user-email">
                Email
              </label>
              <input
                id="git-user-email"
                className="field"
                value={gitEmailDraft}
                onChange={(e) => setGitEmailDraft(e.target.value)}
                placeholder="forget-me-note@local"
                aria-label={t("settings.gitUserEmail")}
              />
              <button
                type="button"
                className="btn settings-mt"
                onClick={() => {
                  void onGitIdentityChange(gitNameDraft, gitEmailDraft);
                  setOkMsg(t("settings.gitSaved"));
                }}
              >
                {t("settings.saveGit")}
              </button>
        </section>
        )}

        {show("export") && (
        <section className="sync-card" data-settings-section="export">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("export")}
            </div>
          )}
              <div className="insight-chart-title">{t("settings.export")}</div>
              <p className="sync-help muted">{t("settings.exportHelp")}</p>
              <button
                type="button"
                className="btn"
                disabled={exportBusy}
                onClick={() => {
                  void (async () => {
                    setError(null);
                    setOkMsg(null);
                    const dest = await pickSavePath({
                      title: "Export vault zip",
                      defaultPath: "vault.zip",
                      filters: [
                        { name: t("settings.zipArchive"), extensions: ["zip"] },
                      ],
                    });
                    if (!dest) return;
                    setExportBusy(true);
                    try {
                      const path = await exportVaultZip(dest);
                      setOkMsg(`${t("settings.export")}: ${path}`);
                    } catch (err) {
                      setError(
                        err instanceof Error ? err.message : String(err),
                      );
                    } finally {
                      setExportBusy(false);
                    }
                  })();
                }}
              >
                {exportBusy ? t("settings.exportBusy") : t("settings.exportZip")}
              </button>

              <div className="insight-chart-title settings-mt-2xl">
                {t("settings.batchExport")}
              </div>
              <p className="sync-help muted">{t("settings.batchExportHelp")}</p>
              <div className="sync-row settings-row-wrap">
                {(
                  [
                    ["folder", "settings.batchByFolder"],
                    ["tag", "settings.batchByTag"],
                    ["all", "settings.batchAllNotes"],
                  ] as const
                ).map(([value, labelKey]) => (
                  <button
                    key={value}
                    type="button"
                    className={`btn ${batchMode === value ? "btn-primary" : ""}`}
                    aria-pressed={batchMode === value}
                    onClick={() => setBatchMode(value)}
                  >
                    {t(labelKey)}
                  </button>
                ))}
              </div>
              {batchMode === "folder" && (
                <label className="meta-field settings-block-mt">
                  <span className="meta-label">{t("settings.batchFolder")}</span>
                  <select
                    className="field"
                    value={batchFolder}
                    onChange={(e) => setBatchFolder(e.target.value)}
                  >
                    <option value="">{t("settings.batchRootFolder")}</option>
                    {folders.map((f: any) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {batchMode === "tag" && (
                <label className="meta-field settings-block-mt">
                  <span className="meta-label">{t("settings.batchTag")}</span>
                  <select
                    className="field"
                    value={batchTag}
                    onChange={(e) => setBatchTag(e.target.value)}
                  >
                    <option value="">{t("settings.batchPickTag")}</option>
                    {(vaultIndex?.tags ?? []).map((tag: any) => (
                      <option key={tag.key} value={tag.label}>
                        #{tag.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button
                type="button"
                className="btn settings-mt"
                disabled={
                  batchBusy ||
                  notes.length === 0 ||
                  (batchMode === "tag" && !batchTag) ||
                  !vaultIndex
                }
                onClick={() => {
                  void (async () => {
                    if (!vaultIndex) return;
                    setError(null);
                    setOkMsg(null);
                    const scope: BatchExportScope =
                      batchMode === "all"
                        ? { kind: "all" }
                        : batchMode === "tag"
                          ? { kind: "tag", tag: batchTag }
                          : { kind: "folder", folder: batchFolder };
                    const selected = resolveBatchNotes(notes, vaultIndex, scope);
                    if (selected.length === 0) {
                      setError(t("settings.batchEmpty"));
                      return;
                    }
                    const dest = await pickSavePath({
                      title: t("settings.batchExport"),
                      defaultPath: "notes-html.zip",
                      filters: [
                        { name: t("settings.zipArchive"), extensions: ["zip"] },
                      ],
                    });
                    if (!dest) return;
                    setBatchBusy(true);
                    try {
                      const { path, count } = await batchExportHtmlZip(
                        selected,
                        dest,
                      );
                      setOkMsg(
                        t("settings.batchExportDone", { count, path }),
                      );
                    } catch (err) {
                      setError(
                        err instanceof Error ? err.message : String(err),
                      );
                    } finally {
                      setBatchBusy(false);
                    }
                  })();
                }}
              >
                {batchBusy
                  ? t("settings.exportBusy")
                  : t("settings.batchExportRun")}
              </button>

              <div className="insight-chart-title settings-mt-2xl">
                {t("settings.publishSite")}
              </div>
              <p className="sync-help muted">{t("settings.publishSiteHelp")}</p>
              <button
                type="button"
                className="btn"
                style={{ marginTop: "0.35rem" }}
                disabled={
                  publishBusy ||
                  notes.length === 0 ||
                  (batchMode === "tag" && !batchTag) ||
                  !vaultIndex
                }
                onClick={() => {
                  void (async () => {
                    if (!vaultIndex) return;
                    setError(null);
                    setOkMsg(null);
                    const scope: BatchExportScope =
                      batchMode === "all"
                        ? { kind: "all" }
                        : batchMode === "tag"
                          ? { kind: "tag", tag: batchTag }
                          : { kind: "folder", folder: batchFolder };
                    const selected = resolveBatchNotes(notes, vaultIndex, scope);
                    if (selected.length === 0) {
                      setError(t("settings.batchEmpty"));
                      return;
                    }
                    const destDir = await pickFolderPath({
                      directory: true,
                      multiple: false,
                      title: t("settings.publishSitePick"),
                    });
                    if (!destDir || Array.isArray(destDir)) return;
                    setPublishBusy(true);
                    try {
                      const result = await publishStaticSite({
                        notes,
                        allNotes: notes,
                        index: vaultIndex,
                        scope,
                        destDir,
                      });
                      setOkMsg(
                        t("settings.publishSiteDone", {
                          pages: result.pageCount,
                          media: result.mediaCount,
                          path: result.dest,
                        }),
                      );
                    } catch (err) {
                      setError(
                        err instanceof Error ? err.message : String(err),
                      );
                    } finally {
                      setPublishBusy(false);
                    }
                  })();
                }}
              >
                {publishBusy
                  ? t("settings.exportBusy")
                  : t("settings.publishSiteRun")}
              </button>
        </section>
        )}

        {show("remoteMedia") && (
        <section className="sync-card" data-settings-section="remoteMedia">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("remoteMedia")}
            </div>
          )}
          <div className="insight-chart-title">{t("settings.remoteMedia")}</div>
          <p className="sync-help muted">{t("settings.remoteMediaHelp")}</p>
          {s3Status && (
            <p className="sync-help muted">
              {s3Status.awsCliPresent
                ? t("settings.remoteMediaAwsOk")
                : t("settings.remoteMediaAwsMissing")}
              {s3Status.configured
                ? ` · ${t("settings.remoteMediaConfigured")}`
                : ` · ${t("settings.remoteMediaNotConfigured")}`}
            </p>
          )}
          <label className="meta-field settings-block-mt">
            <span className="meta-label">{t("settings.remoteMediaBucket")}</span>
            <input
              className="field"
              value={s3Bucket}
              onChange={(e) => setS3Bucket(e.target.value)}
              placeholder="my-vault-media"
            />
          </label>
          <label className="meta-field settings-block-mt-sm">
            <span className="meta-label">{t("settings.remoteMediaPrefix")}</span>
            <input
              className="field"
              value={s3Prefix}
              onChange={(e) => setS3Prefix(e.target.value)}
              placeholder="media/"
            />
          </label>
          <label className="meta-field settings-block-mt-sm">
            <span className="meta-label">{t("settings.remoteMediaRegion")}</span>
            <input
              className="field"
              value={s3Region}
              onChange={(e) => setS3Region(e.target.value)}
              placeholder="eu-west-1"
            />
          </label>
          <label className="meta-field settings-block-mt-sm">
            <span className="meta-label">{t("settings.remoteMediaUrlBase")}</span>
            <input
              className="field"
              value={s3UrlBase}
              onChange={(e) => setS3UrlBase(e.target.value)}
              placeholder="https://cdn.example.com"
            />
          </label>
          <button
            type="button"
            className="btn settings-mt-md"
            disabled={s3Busy}
            onClick={() => {
              setS3Busy(true);
              setError(null);
              void patchSettings({
                    mediaS3Bucket: s3Bucket.trim() || null,
                    mediaS3Prefix: s3Prefix.trim() || "media/",
                    mediaS3Region: s3Region.trim() || null,
                    mediaUrlBase: s3UrlBase.trim() || null,
                  })
                .then(() => mediaRemoteStatus())
                .then((st: any) => {
                  setS3Status(st);
                  setOkMsg(t("settings.remoteMediaSaved"));
                })
                .catch((err: any) =>
                  setError(err instanceof Error ? err.message : String(err)),
                )
                .finally(() => setS3Busy(false));
            }}
          >
            {s3Busy ? t("common.saving") : t("settings.remoteMediaSave")}
          </button>
        </section>
        )}

        {show("backups") && (
        <section className="sync-card" data-settings-section="backups">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("backups")}
            </div>
          )}
          <div className="insight-chart-title">{t("settings.backups")}</div>
          <p className="sync-help muted">
            {hasCapability("folderPicker")
              ? t("settings.backupsHelp")
              : t("settings.backupsHelpMobile")}
          </p>
          <label className="assist-web-toggle settings-mt">
            <input
              type="checkbox"
              checked={backupEnabled}
              onChange={(e) => setBackupEnabled(e.target.checked)}
            />
            {t("settings.backupsEnable")}
          </label>
          {hasCapability("folderPicker") ? (
          <label className="meta-field settings-block-mt">
            <span className="meta-label">{t("settings.backupsFolder")}</span>
            <div className="sync-row settings-row-wrap">
              <input
                className="field"
                style={{ flex: 1, minWidth: "12rem" }}
                value={backupFolder}
                onChange={(e) => setBackupFolder(e.target.value)}
                placeholder="/path/to/backups"
                spellCheck={false}
              />
              <button
                type="button"
                className="btn"
                onClick={() => {
                  void (async () => {
                    const dest = await open({
                      directory: true,
                      multiple: false,
                      title: t("settings.backupsPickFolder"),
                    });
                    if (!dest || Array.isArray(dest)) return;
                    setBackupFolder(dest);
                  })();
                }}
              >
                {t("settings.backupsPickFolder")}
              </button>
            </div>
          </label>
          ) : (
            <p className="sync-help muted settings-block-mt">
              {t("settings.backupsFolderMobile")}
            </p>
          )}
          <label className="meta-field settings-block-mt-sm">
            <span className="meta-label">{t("settings.backupsInterval")}</span>
            <input
              className="field"
              type="number"
              min={1}
              max={168}
              value={backupIntervalHours}
              onChange={(e) =>
                setBackupIntervalHours(
                  Math.min(168, Math.max(1, Number(e.target.value) || 24)),
                )
              }
            />
          </label>
          <label className="meta-field settings-block-mt-sm">
            <span className="meta-label">{t("settings.backupsRetain")}</span>
            <input
              className="field"
              type="number"
              min={1}
              max={50}
              value={backupRetain}
              onChange={(e) =>
                setBackupRetain(
                  Math.min(50, Math.max(1, Number(e.target.value) || 7)),
                )
              }
            />
          </label>
          {backupLastAtMs != null && (
            <p className="sync-help muted settings-mt-sm">
              {t("settings.backupsLast", {
                when: new Date(backupLastAtMs).toLocaleString(),
              })}
            </p>
          )}
          <div className="sync-row" style={{ marginTop: "0.65rem", gap: "0.4rem", flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn"
              disabled={backupBusy}
              onClick={() => {
                setBackupBusy(true);
                setError(null);
                void setBackupPrefs({
                  enabled: backupEnabled,
                  folder: backupFolder.trim() || null,
                  intervalHours: backupIntervalHours,
                  retain: backupRetain,
                })
                  .then(() => getAppConfig())
                  .then((c: any) => {
                    setBackupEnabled(c.backupEnabled);
                    setBackupFolder(c.backupFolder ?? "");
                    setBackupIntervalHours(c.backupIntervalHours);
                    setBackupRetain(c.backupRetain);
                    setBackupLastAtMs(c.backupLastAtMs);
                    setOkMsg(t("settings.backupsSaved"));
                  })
                  .catch((err: any) =>
                    setError(err instanceof Error ? err.message : String(err)),
                  )
                  .finally(() => setBackupBusy(false));
              }}
            >
              {backupBusy ? t("common.saving") : t("settings.backupsSave")}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={
                backupBusy ||
                (hasCapability("folderPicker") && !backupFolder.trim())
              }
              onClick={() => {
                setBackupBusy(true);
                setError(null);
                void (async () => {
                  try {
                    await setBackupPrefs({
                      enabled: backupEnabled,
                      folder: backupFolder.trim() || null,
                      intervalHours: backupIntervalHours,
                      retain: backupRetain,
                    });
                    const path = await runVaultBackup({
                      folder: backupFolder.trim() || null,
                      retain: backupRetain,
                    });
                    const c = await getAppConfig();
                    setBackupLastAtMs(c.backupLastAtMs);
                    setOkMsg(t("settings.backupsDone", { path }));
                  } catch (err) {
                    setError(err instanceof Error ? err.message : String(err));
                  } finally {
                    setBackupBusy(false);
                  }
                })();
              }}
            >
              {backupBusy ? t("settings.backupsBusy") : t("settings.backupsNow")}
            </button>
          </div>
        </section>
        )}

        {show("capture") && (
        <section className="sync-card" data-settings-section="capture">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("capture")}
            </div>
          )}
          <div className="insight-chart-title">{t("settings.capture")}</div>
          <p className="sync-help muted">{t("settings.captureHelp")}</p>
          <label className="meta-field settings-block-mt">
            <span className="meta-label">{t("settings.inboxPath")}</span>
            <input
              className="field mono"
              value={inboxPathDraft}
              onChange={(e) => setInboxPathDraft(e.target.value)}
              placeholder="Inbox.md"
              spellCheck={false}
            />
          </label>
          <label className="sync-check settings-mt">
            <input
              type="checkbox"
              checked={captureToInbox}
              onChange={(e) => setCaptureToInbox(e.target.checked)}
            />
            {t("settings.captureToInbox")}
          </label>
          <p className="sync-help muted">{t("settings.captureToInboxHelp")}</p>
          <label className="sync-check settings-mt-sm">
            <input
              type="checkbox"
              checked={inboxFileBacklink}
              onChange={(e) => setInboxFileBacklink(e.target.checked)}
            />
            {t("settings.inboxFileBacklink")}
          </label>
          <label className="sync-check settings-mt-sm">
            <input
              type="checkbox"
              checked={captureStampSource}
              onChange={(e) => setCaptureStampSource(e.target.checked)}
            />
            {t("settings.captureStampSource")}
          </label>
          <label className="sync-check settings-mt-sm">
            <input
              type="checkbox"
              checked={captureStampFrontApp}
              disabled={!captureStampSource}
              onChange={(e) => setCaptureStampFrontApp(e.target.checked)}
            />
            {t("settings.captureStampFrontApp")}
          </label>
          <p className="sync-help muted">{t("settings.captureStampHelp")}</p>
          <label className="sync-check settings-mt-md">
            <input
              type="checkbox"
              checked={briefShowOnOpen}
              onChange={(e) => setBriefShowOnOpen(e.target.checked)}
            />
            {t("settings.briefShowOnOpen")}
          </label>
          <p className="sync-help muted">{t("settings.briefShowOnOpenHelp")}</p>
          <label className="sync-check settings-mt-md">
            <input
              type="checkbox"
              checked={briefOnThisDay}
              onChange={(e) => setBriefOnThisDay(e.target.checked)}
            />
            {t("settings.briefOnThisDay")}
          </label>
          <p className="sync-help muted">{t("settings.briefOnThisDayHelp")}</p>
          <label className="sync-check settings-mt-md">
            <input
              type="checkbox"
              checked={briefRediscover}
              onChange={(e) => setBriefRediscover(e.target.checked)}
            />
            {t("settings.briefRediscover")}
          </label>
          <p className="sync-help muted">{t("settings.briefRediscoverHelp")}</p>
          <div className="insight-chart-title settings-mt-md">
            {t("settings.rollover")}
          </div>
          <p className="sync-help muted">{t("settings.rolloverHelp")}</p>
          <label className="settings-field">
            <span>{t("settings.rolloverMode")}</span>
            <select
              value={rolloverMode}
              onChange={(e) =>
                setRolloverMode(e.target.value as "off" | "ask" | "always")
              }
            >
              <option value="off">{t("settings.rolloverModeOff")}</option>
              <option value="ask">{t("settings.rolloverModeAsk")}</option>
              <option value="always">{t("settings.rolloverModeAlways")}</option>
            </select>
          </label>
          <label className="settings-field">
            <span>{t("settings.rolloverLookback")}</span>
            <input
              type="number"
              min={1}
              max={30}
              value={rolloverLookbackDays}
              onChange={(e) =>
                setRolloverLookbackDays(
                  Math.min(30, Math.max(1, Number(e.target.value) || 7)),
                )
              }
            />
          </label>
          <label className="settings-field">
            <span>{t("settings.rolloverStyle")}</span>
            <select
              value={rolloverStyle}
              onChange={(e) =>
                setRolloverStyle(e.target.value as "move" | "copy")
              }
            >
              <option value="move">{t("settings.rolloverStyleMove")}</option>
              <option value="copy">{t("settings.rolloverStyleCopy")}</option>
            </select>
          </label>
          <button
            type="button"
            className="btn settings-mt"
            onClick={() => {
              void (async () => {
                try {
                  await patchSettings({
                    inboxPath: inboxPathDraft.trim() || "Inbox.md",
                    captureToInbox,
                    inboxFileBacklink,
                    captureStampSource,
                    captureStampFrontApp,
                    briefOnThisDay,
                    briefRediscover,
                  });
                  const cfg = await getAppConfig();
                  await setBriefPrefs({
                    showOnOpen: briefShowOnOpen,
                    dismissedDay: briefShowOnOpen
                      ? null
                      : (cfg.briefDismissedDay ?? null),
                  });
                  await setRolloverPrefs({
                    mode: rolloverMode,
                    lookbackDays: rolloverLookbackDays,
                    style: rolloverStyle,
                    doneDay: cfg.rolloverDoneDay,
                  });
                  setOkMsg(t("settings.captureSaved"));
                } catch (err) {
                  setError(err instanceof Error ? err.message : String(err));
                }
              })();
            }}
          >
            {t("common.save")}
          </button>
          <BookmarkletLink onCopied={(msg) => setOkMsg(msg)} />
        </section>
        )}

        {show("vaultImport") && (
        <section className="sync-card" data-settings-section="vaultImport">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("vaultImport")}
            </div>
          )}
          <div className="insight-chart-title">{t("import.title")}</div>
          <p className="sync-help muted">{t("import.help")}</p>
          <div
            className="sync-row"
            style={{ flexWrap: "wrap", gap: "0.4rem", marginTop: "0.55rem" }}
          >
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setImportWizardOpen(true)}
            >
              {t("import.openWizard")}
            </button>
          </div>
        </section>
        )}

        {show("vaultHealth") && (
        <section className="sync-card" data-settings-section="vaultHealth">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("vaultHealth")}
            </div>
          )}
          <div className="insight-chart-title">{t("settings.vaultHealth")}</div>
          <p className="sync-help muted">{t("settings.vaultHealthHelp")}</p>
          <div
            className="sync-row"
            style={{ flexWrap: "wrap", gap: "0.4rem", marginTop: "0.55rem" }}
          >
            <button
              type="button"
              className="btn"
              disabled={healthBusy}
              onClick={() => {
                setHealthBusy(true);
                setError(null);
                void runVaultHealthCheck(notes, { vaultPath })
                  .then(applyHealthReport)
                  .catch((err: any) =>
                    setError(err instanceof Error ? err.message : String(err)),
                  )
                  .finally(() => setHealthBusy(false));
              }}
            >
              {healthBusy
                ? t("settings.vaultHealthBusy")
                : t("settings.vaultHealthRun")}
            </button>
            {healthReport && healthReport.brokenWiki.length > 0 ? (
              <button
                type="button"
                className="btn btn-ghost"
                disabled={healthBusy}
                onClick={() => void fixAllStubs()}
              >
                {t("settings.vaultHealthFixAllStubs")}
              </button>
            ) : null}
            {healthReport?.issues.some((i: any) => i.kind === "broken_anchor") ? (
              <button
                type="button"
                className="btn btn-ghost"
                disabled={healthBusy}
                onClick={() => void fixBrokenAnchors()}
              >
                {t("settings.vaultHealthFixAnchors")}
              </button>
            ) : null}
            {healthReport?.issues.some((i: any) => i.kind === "stale_meta") ? (
              <button
                type="button"
                className="btn btn-ghost"
                disabled={healthBusy}
                onClick={() => void pruneStaleMeta()}
              >
                {t("settings.vaultHealthPruneMeta")}
              </button>
            ) : null}
            {healthReport ? (
              <button
                type="button"
                className="btn btn-ghost"
                disabled={healthBusy}
                onClick={() => void copyHealthReport()}
              >
                {t("settings.vaultHealthCopyReport")}
              </button>
            ) : null}
          </div>
          {healthReport && healthCounts && (
            <div className="settings-mt-lg">
              <p className="muted" style={{ fontSize: "0.8rem" }}>
                {t("settings.vaultHealthSummary", {
                  total: healthCounts.total,
                  errors: healthCounts.errors,
                  warnings: healthCounts.warnings,
                  infos: healthCounts.infos,
                })}
              </p>
              <div
                className="sync-row"
                style={{ flexWrap: "wrap", gap: "0.35rem", margin: "0.45rem 0" }}
              >
                {(
                  [
                    ["all", t("settings.vaultHealthFilterAll")],
                    ["error", t("settings.vaultHealthFilterError")],
                    ["warning", t("settings.vaultHealthFilterWarning")],
                    ["info", t("settings.vaultHealthFilterInfo")],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={`btn btn-ghost${severityFilter === id ? " is-active" : ""}`}
                    style={{ padding: "0.1rem 0.45rem", fontSize: "0.75rem" }}
                    onClick={() => {
                      setSeverityFilter(id);
                      if (id === "info") setInfoOpen(true);
                    }}
                  >
                    {label}
                  </button>
                ))}
                {severityFilter === "all" &&
                (grouped?.info.length ?? 0) > 0 &&
                !infoOpen ? (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ padding: "0.1rem 0.45rem", fontSize: "0.75rem" }}
                    onClick={() => setInfoOpen(true)}
                  >
                    {t("settings.vaultHealthShowInfo", {
                      count: grouped!.info.length,
                    })}
                  </button>
                ) : null}
              </div>
              {visibleIssues.length === 0 ? (
                <p className="muted" style={{ fontSize: "0.8rem" }}>
                  {healthCounts.total === 0
                    ? t("settings.vaultHealthClean")
                    : t("settings.vaultHealthFilterEmpty")}
                </p>
              ) : (
                <ul className="session-log-list">
                  {visibleIssues.slice(0, 120).map((issue, i) => {
                    const mediaPath = issue.mediaPath ?? (issue.kind === "orphan_media" ? issue.detail : null);
                    const paths = issue.paths ?? [];
                    return (
                      <li
                        key={`${issue.kind}:${issue.notePath ?? ""}:${issue.detail}:${i}`}
                        className="session-log-item"
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: "0.35rem",
                          alignItems: "center",
                        }}
                      >
                        <span className="mono muted" style={{ fontSize: "0.7rem" }}>
                          {issue.severity}
                        </span>
                        <span className="mono muted" style={{ fontSize: "0.7rem" }}>
                          {issue.kind}
                        </span>
                        {issue.notePath && onOpenNote ? (
                          <button
                            type="button"
                            className="btn btn-ghost"
                            style={{ padding: "0.1rem 0.35rem", fontSize: "0.75rem" }}
                            onClick={() =>
                              onOpenNote(issue.notePath!, {
                                line: issue.line,
                              })
                            }
                          >
                            {issue.notePath}
                            {issue.line != null ? `:${issue.line + 1}` : ""}
                          </button>
                        ) : null}
                        <span className="mono muted">{issue.detail}</span>
                        {issue.kind === "broken_wiki" ? (
                          <button
                            type="button"
                            className="btn btn-ghost"
                            style={{ padding: "0.1rem 0.35rem", fontSize: "0.75rem" }}
                            disabled={healthBusy}
                            onClick={() => void createStubForIssue(issue)}
                          >
                            {t("settings.vaultHealthCreateStub")}
                          </button>
                        ) : null}
                        {mediaPath && vaultPath ? (
                          <button
                            type="button"
                            className="btn btn-ghost"
                            style={{ padding: "0.1rem 0.35rem", fontSize: "0.75rem" }}
                            disabled={healthBusy}
                            onClick={() => {
                              void revealPath(
                                absVaultPath(vaultPath, mediaPath),
                              ).catch((err: any) =>
                                setError(
                                  err instanceof Error
                                    ? err.message
                                    : String(err),
                                ),
                              );
                            }}
                          >
                            {t("settings.vaultHealthReveal")}
                          </button>
                        ) : null}
                        {issue.kind === "orphan_media" && mediaPath ? (
                          <button
                            type="button"
                            className="btn btn-ghost"
                            style={{ padding: "0.1rem 0.35rem", fontSize: "0.75rem" }}
                            disabled={healthBusy}
                            onClick={() => void trashOrphanMedia(mediaPath)}
                          >
                            {t("common.trash")}
                          </button>
                        ) : null}
                        {issue.kind === "duplicate_daily" && paths.length > 1 ? (
                          <>
                            {paths.map((path: string) =>
                              onOpenNote ? (
                                <button
                                  key={path}
                                  type="button"
                                  className="btn btn-ghost"
                                  style={{ padding: "0.1rem 0.35rem", fontSize: "0.75rem" }}
                                  onClick={() => onOpenNote(path)}
                                >
                                  {path}
                                </button>
                              ) : null,
                            )}
                            <button
                              type="button"
                              className="btn btn-ghost"
                              style={{ padding: "0.1rem 0.35rem", fontSize: "0.75rem" }}
                              disabled={healthBusy}
                              onClick={() => void trashDailyExtras(issue)}
                            >
                              {t("settings.vaultHealthTrashExtras")}
                            </button>
                          </>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </section>
        )}

    </>
  );
}
