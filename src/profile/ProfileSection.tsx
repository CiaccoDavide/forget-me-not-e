import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { learningRead, learningWrite, profileRead, profileWrite, type Learning } from "./api";
import { EMPTY_PROFILE, parseProfile, serializeProfile, suggestInterests, type Profile } from "./profile";

type Props = {
  onError: (message: string) => void;
  onOk: (message: string) => void;
  confirm: (message: string, opts?: { title?: string; confirmLabel?: string; danger?: boolean }) => Promise<boolean>;
};

const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

/** Settings → Profile (#78): what Assist and News should know about you. */
export function ProfileSection({ onError, onOk, confirm }: Props) {
  const { t } = useTranslation();
  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE);
  const [raw, setRaw] = useState("");
  const [rawMode, setRawMode] = useState(false);
  const [learning, setLearning] = useState<Learning>({ enabled: false, counts: {} });

  const err = useCallback((e: unknown) => onError(e instanceof Error ? e.message : String(e)), [onError]);

  useEffect(() => {
    void profileRead()
      .then((text) => {
        setRaw(text);
        setProfile(parseProfile(text));
      })
      .catch(err);
    void learningRead().then(setLearning).catch(() => {});
  }, [err]);

  const save = async (next: Profile, text = serializeProfile(next)) => {
    try {
      await profileWrite(text);
      setProfile(next);
      setRaw(text);
      onOk(t("profile.saved"));
    } catch (e) {
      err(e);
    }
  };

  const suggestions = learning.enabled ? suggestInterests(profile, learning.counts, 3) : [];

  return (
    <div className="profile-section">
      <div className="insight-chart-title">{t("profile.title")}</div>
      <p className="sync-help muted">{t("profile.help")}</p>

      {rawMode ? (
        <>
          <textarea
            className="field profile-raw"
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            rows={14}
            aria-label={t("profile.title")}
          />
          <div className="sync-row" style={{ gap: "0.4rem" }}>
            <button type="button" className="btn btn-primary" onClick={() => void save(parseProfile(raw), raw)}>
              {t("common.save")}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setRawMode(false)}>
              {t("profile.form")}
            </button>
          </div>
        </>
      ) : (
        <form
          className="profile-form"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void save({
              ...profile,
              about: String(f.get("about") ?? "").trim(),
              interests: list(String(f.get("interests") ?? "")),
              follow: list(String(f.get("follow") ?? "")),
              mute: list(String(f.get("mute") ?? "")),
              tone: String(f.get("tone") ?? "").trim(),
            });
          }}
        >
          <label className="meta-field">
            <span className="meta-label">{t("profile.about")}</span>
            <textarea className="field" name="about" defaultValue={profile.about} key={`a-${raw}`} rows={2} />
          </label>
          <label className="meta-field">
            <span className="meta-label">{t("profile.interests")}</span>
            <input className="field" name="interests" defaultValue={profile.interests.join(", ")} key={`i-${raw}`} />
          </label>
          <label className="meta-field">
            <span className="meta-label">{t("profile.follow")}</span>
            <input className="field" name="follow" defaultValue={profile.follow.join(", ")} key={`f-${raw}`} />
          </label>
          <label className="meta-field">
            <span className="meta-label">{t("profile.mute")}</span>
            <input className="field" name="mute" defaultValue={profile.mute.join(", ")} key={`m-${raw}`} />
          </label>
          <label className="meta-field">
            <span className="meta-label">{t("profile.tone")}</span>
            <input className="field" name="tone" defaultValue={profile.tone} key={`t-${raw}`} placeholder={t("profile.tonePlaceholder")} />
          </label>
          <div className="sync-row" style={{ gap: "0.4rem", flexWrap: "wrap" }}>
            <button type="submit" className="btn btn-primary">
              {t("common.save")}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setRawMode(true)}>
              {t("profile.editRaw")}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-danger"
              onClick={() =>
                void (async () => {
                  const ok = await confirm(t("profile.clearConfirm"), {
                    title: t("profile.title"),
                    confirmLabel: t("profile.clear"),
                    danger: true,
                  });
                  if (!ok) return;
                  await save(EMPTY_PROFILE, "");
                  await learningWrite({ enabled: learning.enabled, counts: {} }).catch(() => {});
                  setLearning((l) => ({ ...l, counts: {} }));
                })()
              }
            >
              {t("profile.clear")}
            </button>
          </div>
        </form>
      )}

      <label className="assist-web-toggle" style={{ marginTop: "0.6rem" }}>
        <input
          type="checkbox"
          checked={learning.enabled}
          onChange={(e) => {
            const next = { ...learning, enabled: e.target.checked };
            setLearning(next);
            void learningWrite(next).catch(err);
          }}
        />
        {t("profile.learn")}
      </label>
      <p className="sync-help muted">{t("profile.learnHelp")}</p>
      {suggestions.length > 0 && (
        <ul className="hf-model-list">
          {suggestions.map((s) => (
            <li key={s} className="hf-model-row">
              <span>{t("profile.suggestion", { term: s })}</span>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => void save({ ...profile, interests: [...profile.interests, s] })}
              >
                {t("profile.addInterest")}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => void save({ ...profile, dismissed: [...profile.dismissed, s] })}
              >
                {t("profile.dismiss")}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
