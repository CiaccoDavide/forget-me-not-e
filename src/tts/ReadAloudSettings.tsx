import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { cancelModelDownload } from "../app/downloads";
import { ProgressBar } from "../ui/ProgressBar";
import { patchSettings, readSettings } from "../vault/api";
import {
  formatVoiceBytes,
  onTtsVoiceProgress,
  ttsStatus,
  ttsSynthesize,
  ttsVoiceDelete,
  ttsVoiceDownload,
  type TtsStatus,
  type TtsVoiceStatus,
} from "./api";
import {
  formatTtsSampleError,
  loadTtsWavBytes,
  playWavBytes,
  primeTtsAudioContext,
} from "./playWav";
import { readAloudPlayer } from "./player";

const SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

const LANG_ORDER = [
  "en",
  "de",
  "nl",
  "pl",
  "ar",
  "it",
  "es",
  "fr",
  "pt",
  "ja",
  "zh",
  "ko",
] as const;

function primaryLang(v: TtsVoiceStatus): string {
  return (v.languages[0] ?? "en").toLowerCase().slice(0, 2);
}

function sampleSentence(
  lang: string,
  t: (k: string, opts?: { defaultValue?: string }) => string,
): string {
  return t(`settings.readAloudSample.${lang}`, {
    defaultValue: t("settings.readAloudSample.en"),
  });
}

export function ReadAloudSettings() {
  const { t, i18n } = useTranslation();
  const [status, setStatus] = useState<TtsStatus | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [voiceByLang, setVoiceByLang] = useState<Record<string, string>>({});
  const [speakerByVoice, setSpeakerByVoice] = useState<Record<string, number>>(
    {},
  );
  const [speed, setSpeed] = useState(1);
  const [readCode, setReadCode] = useState(false);
  const [pauseParagraphs, setPauseParagraphs] = useState(true);
  const [sampleBusy, setSampleBusy] = useState(false);

  const refresh = useCallback(async () => {
    const s = await ttsStatus();
    setStatus(s);
  }, []);

  useEffect(() => {
    void refresh().catch((e) =>
      setError(e instanceof Error ? e.message : String(e)),
    );
    void readSettings()
      .then((s) => {
        const vbl = s.ttsVoiceByLang ?? {};
        const sbv = s.ttsSpeakerByVoice ?? {};
        const spd = typeof s.ttsSpeed === "number" ? s.ttsSpeed : 1;
        const rc = s.ttsReadCode === true;
        const pp = s.ttsPauseParagraphs !== false;
        setVoiceByLang(vbl);
        setSpeakerByVoice(sbv);
        setSpeed(spd);
        setReadCode(rc);
        setPauseParagraphs(pp);
        readAloudPlayer.setPrefs({
          voiceByLang: vbl,
          speakerByVoice: sbv,
          speed: spd,
          readCode: rc,
          pauseParagraphs: pp,
        });
      })
      .catch(() => undefined);
  }, [refresh]);

  useEffect(() => {
    let stop: (() => void) | undefined;
    void onTtsVoiceProgress((msg) => setProgress(msg)).then((fn) => {
      stop = fn;
    });
    return () => stop?.();
  }, []);

  const persist = async (patch: {
    ttsVoiceByLang?: Record<string, string>;
    ttsSpeakerByVoice?: Record<string, number>;
    ttsSpeed?: number;
    ttsReadCode?: boolean;
    ttsPauseParagraphs?: boolean;
  }) => {
    await patchSettings(patch);
    readAloudPlayer.setPrefs({
      voiceByLang: patch.ttsVoiceByLang ?? voiceByLang,
      speakerByVoice: patch.ttsSpeakerByVoice ?? speakerByVoice,
      speed: patch.ttsSpeed ?? speed,
      readCode: patch.ttsReadCode ?? readCode,
      pauseParagraphs: patch.ttsPauseParagraphs ?? pauseParagraphs,
    });
  };

  const grouped = useMemo(() => {
    const voices = status?.voices ?? [];
    const map = new Map<string, TtsVoiceStatus[]>();
    for (const v of voices) {
      const lang = primaryLang(v);
      const list = map.get(lang) ?? [];
      list.push(v);
      map.set(lang, list);
    }
    const keys = [
      ...LANG_ORDER.filter((l) => map.has(l)),
      ...[...map.keys()].filter((k) => !(LANG_ORDER as readonly string[]).includes(k)),
    ];
    return keys.map((lang) => ({ lang, voices: map.get(lang) ?? [] }));
  }, [status]);

  const diskBytes = useMemo(() => {
    if (!status) return 0;
    return status.voices
      .filter((v) => v.installed)
      .reduce((sum, v) => sum + (v.sizeBytes || 0), 0);
  }, [status]);

  const uiLang = (i18n.language || "en").toLowerCase().slice(0, 2);
  const catalogLangs = useMemo(() => {
    const set = new Set<string>();
    for (const v of status?.voices ?? []) {
      for (const l of v.languages) set.add(l.toLowerCase().slice(0, 2));
    }
    return set;
  }, [status]);
  const unsupportedUi =
    uiLang === "ko" || (uiLang.length === 2 && !catalogLangs.has(uiLang) && catalogLangs.size > 0);

  const downloadVoice = async (id: string) => {
    setError(null);
    setBusyId(id);
    setProgress(null);
    try {
      await ttsVoiceDownload(id);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
      setProgress(null);
    }
  };

  const deleteVoice = async (id: string) => {
    setError(null);
    setBusyId(id);
    try {
      await ttsVoiceDelete(id);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  };

  const sampleVoice = async (voice: TtsVoiceStatus) => {
    if (!voice.installed) return;
    setSampleBusy(true);
    setError(null);
    try {
      // Unlock Web Audio while we still have the click gesture (#162).
      await primeTtsAudioContext();
      const lang = primaryLang(voice);
      const text = sampleSentence(lang, t);
      const speaker =
        speakerByVoice[voice.id] ?? voice.speakers[0]?.id ?? 0;
      const res = await ttsSynthesize({
        text,
        voiceId: voice.id,
        speaker,
        speed,
        requestId: `sample-${voice.id}-${Date.now()}`,
      });
      const bytes = await loadTtsWavBytes(res.path);
      await playWavBytes(bytes);
    } catch (e) {
      setError(formatTtsSampleError(e, t));
    } finally {
      setSampleBusy(false);
    }
  };

  const setDefaultForLang = async (lang: string, voiceId: string) => {
    const next = { ...voiceByLang, [lang]: voiceId };
    setVoiceByLang(next);
    await persist({ ttsVoiceByLang: next });
  };

  const setSpeaker = async (voiceId: string, speaker: number) => {
    const next = { ...speakerByVoice, [voiceId]: speaker };
    setSpeakerByVoice(next);
    await persist({ ttsSpeakerByVoice: next });
  };

  return (
    <div className="read-aloud-settings">
      <p className="sync-help muted">{t("settings.readAloudHelp")}</p>
      <p className="sync-help muted" style={{ marginTop: "0.55rem" }}>
        {!status
          ? t("common.loading")
          : status.sidecarPresent
            ? t("settings.readAloudEngineReady")
            : t("settings.readAloudEngineMissing")}
      </p>
      {status && (
        <p className="sync-help muted">
          {t("settings.readAloudVoicesInstalled", {
            count: status.voices.filter((v) => v.installed).length,
          })}
          {diskBytes > 0
            ? ` · ${t("settings.readAloudDiskUsed", {
                size: formatVoiceBytes(diskBytes),
              })}`
            : null}
        </p>
      )}
      {unsupportedUi && (
        <p className="sync-help muted" role="status">
          {t("settings.readAloudUnsupportedLang", { lang: uiLang })}
        </p>
      )}

      <div
        className="sync-row"
        style={{ marginTop: "0.75rem", flexWrap: "wrap", gap: "0.65rem" }}
      >
        <label className="meta-field">
          <span className="meta-label">{t("settings.readAloudDefaultSpeed")}</span>
          <select
            className="field"
            value={String(speed)}
            aria-label={t("settings.readAloudDefaultSpeed")}
            onChange={(e) => {
              const next = Number(e.target.value);
              setSpeed(next);
              void persist({ ttsSpeed: next });
            }}
          >
            {SPEEDS.map((s) => (
              <option key={s} value={String(s)}>
                {s}×
              </option>
            ))}
          </select>
        </label>
        <label className="meta-field" style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}>
          <input
            type="checkbox"
            checked={readCode}
            onChange={(e) => {
              const next = e.target.checked;
              setReadCode(next);
              void persist({ ttsReadCode: next });
            }}
          />
          <span className="meta-label">{t("settings.readAloudReadCode")}</span>
        </label>
        <label className="meta-field" style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}>
          <input
            type="checkbox"
            checked={pauseParagraphs}
            onChange={(e) => {
              const next = e.target.checked;
              setPauseParagraphs(next);
              void persist({ ttsPauseParagraphs: next });
            }}
          />
          <span className="meta-label">{t("settings.readAloudPauseParagraphs")}</span>
        </label>
      </div>

      {error && (
        <p className="sync-help" role="alert" style={{ color: "var(--danger)", marginTop: "0.5rem" }}>
          {error}
        </p>
      )}
      {progress && (
        <div style={{ marginTop: "0.5rem" }} aria-live="polite">
          <ProgressBar label={progress} />
        </div>
      )}

      <div style={{ marginTop: "0.85rem", display: "grid", gap: "0.85rem" }}>
        {grouped.map(({ lang, voices }) => (
          <div key={lang}>
            <div className="meta-label" style={{ marginBottom: "0.35rem" }}>
              {t(`settings.readAloudLang.${lang}`, {
                defaultValue: lang.toUpperCase(),
              })}
            </div>
            <ul className="session-log-list" style={{ margin: 0 }}>
              {voices.map((voice) => {
                const isDefault = voiceByLang[lang] === voice.id
                  || (!voiceByLang[lang] && voice.defaultFor.includes(lang));
                const downloading = busyId === voice.id;
                return (
                  <li
                    key={voice.id}
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: "0.35rem 0.55rem",
                      alignItems: "center",
                      paddingBlock: "0.35rem",
                    }}
                  >
                    <div style={{ flex: "1 1 12rem", minWidth: 0 }}>
                      <div>{voice.label}</div>
                      <div className="muted" style={{ fontSize: "0.75rem" }}>
                        {formatVoiceBytes(voice.sizeBytes)} · {voice.license}
                        {voice.family === "vits" ? ` · ${t("settings.readAloudQualityFast")}` : ` · ${t("settings.readAloudQualityRich")}`}
                        {voice.installed ? ` · ${t("settings.readAloudInstalled")}` : ""}
                        {isDefault ? ` · ${t("settings.readAloudDefault")}` : ""}
                      </div>
                    </div>
                    {voice.installed && voice.speakers.length > 1 && (
                      <label className="meta-field">
                        <span className="visually-hidden">
                          {t("settings.readAloudSpeaker")}
                        </span>
                        <select
                          className="field"
                          value={String(
                            speakerByVoice[voice.id] ?? voice.speakers[0]?.id ?? 0,
                          )}
                          aria-label={t("settings.readAloudSpeaker")}
                          disabled={downloading}
                          onChange={(e) =>
                            void setSpeaker(voice.id, Number(e.target.value))
                          }
                        >
                          {voice.speakers.map((s) => (
                            <option key={s.id} value={String(s.id)}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {voice.installed ? (
                      <>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          disabled={sampleBusy || downloading || !status?.sidecarPresent}
                          onClick={() => void sampleVoice(voice)}
                        >
                          {t("settings.readAloudSampleBtn")}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          disabled={downloading}
                          aria-pressed={isDefault}
                          onClick={() => void setDefaultForLang(lang, voice.id)}
                        >
                          {t("settings.readAloudSetDefault")}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          disabled={downloading}
                          onClick={() => void deleteVoice(voice.id)}
                        >
                          {t("common.delete")}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={!!busyId || !status?.sidecarPresent}
                          onClick={() => void downloadVoice(voice.id)}
                        >
                          {downloading
                            ? t("common.working")
                            : t("settings.readAloudDownload")}
                        </button>
                        {downloading && (
                          <button
                            type="button"
                            className="btn btn-ghost"
                            onClick={() =>
                              void cancelModelDownload(`tts-voice-${voice.id}`)
                            }
                          >
                            {t("common.cancelDownload")}
                          </button>
                        )}
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
