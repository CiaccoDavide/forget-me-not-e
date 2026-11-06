import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFocusTrap } from "../ui/useFocusTrap";
import type { Perspective } from "../vault/types";
import {
  SPACE_ICON_IDS,
  normalizeShortcutSlot,
  normalizeSpaceAccent,
  normalizeSpaceIcon,
  spaceIconComponent,
  type SpaceIconId,
} from "./spaces";

export type SpaceEditPatch = {
  name: string;
  accent: string | null;
  icon: string | null;
  shortcutSlot: number | null;
  mainMode: Perspective["mainMode"];
};

type Props = {
  perspective: Perspective;
  currentMainMode: NonNullable<Perspective["mainMode"]>;
  onClose: () => void;
  onSave: (patch: SpaceEditPatch) => void;
};

export function SpaceEditModal({
  perspective,
  currentMainMode,
  onClose,
  onSave,
}: Props) {
  const { t } = useTranslation();
  const panelRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  useFocusTrap(panelRef);

  const [name, setName] = useState(perspective.name);
  const [accent, setAccent] = useState(perspective.accent ?? "");
  const [icon, setIcon] = useState<SpaceIconId | "">(
    normalizeSpaceIcon(perspective.icon) ?? "",
  );
  const [slot, setSlot] = useState(
    String(normalizeShortcutSlot(perspective.shortcutSlot) ?? ""),
  );
  const [rememberMode, setRememberMode] = useState(Boolean(perspective.mainMode));

  useEffect(() => {
    nameRef.current?.focus();
    nameRef.current?.select();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const nextSlot = slot === "" ? null : normalizeShortcutSlot(Number(slot));
    onSave({
      name: trimmed,
      accent: normalizeSpaceAccent(accent),
      icon: icon || null,
      shortcutSlot: nextSlot,
      mainMode: rememberMode ? currentMainMode : null,
    });
  };

  return (
    <div
      className="palette-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="palette-panel space-edit-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="space-edit-title"
        tabIndex={-1}
      >
        <div className="insight-chart-title" id="space-edit-title">
          {t("org.editSpace")}
        </div>
        <form
          className="space-edit-form"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <label className="space-edit-field">
            <span>{t("org.perspectiveName")}</span>
            <input
              ref={nameRef}
              className="field"
              value={name}
              onChange={(e) => setName(e.target.value)}
              spellCheck={false}
            />
          </label>

          <label className="space-edit-field">
            <span>{t("org.spaceAccent")}</span>
            <div className="space-edit-accent-row">
              <input
                type="color"
                className="space-edit-swatch"
                value={normalizeSpaceAccent(accent) ?? "#6b8f71"}
                onChange={(e) => setAccent(e.target.value)}
                aria-label={t("org.spaceAccent")}
              />
              <input
                className="field"
                value={accent}
                placeholder="#6b8f71"
                onChange={(e) => setAccent(e.target.value)}
                spellCheck={false}
              />
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setAccent("")}
              >
                {t("org.spaceNone")}
              </button>
            </div>
          </label>

          <fieldset className="space-edit-field space-edit-icons">
            <legend>{t("org.spaceIcon")}</legend>
            <div className="space-icon-grid">
              <button
                type="button"
                className={`space-icon-btn${!icon ? " active" : ""}`}
                onClick={() => setIcon("")}
                title={t("org.spaceNone")}
                aria-label={t("org.spaceNone")}
              >
                —
              </button>
              {SPACE_ICON_IDS.map((id) => {
                const Icon = spaceIconComponent(id);
                return (
                  <button
                    key={id}
                    type="button"
                    className={`space-icon-btn${icon === id ? " active" : ""}`}
                    onClick={() => setIcon(id)}
                    title={id}
                    aria-label={id}
                  >
                    <Icon size={16} strokeWidth={1.75} aria-hidden />
                  </button>
                );
              })}
            </div>
          </fieldset>

          <label className="space-edit-field">
            <span>{t("org.spaceSlot")}</span>
            <select
              className="field"
              value={slot}
              onChange={(e) => setSlot(e.target.value)}
            >
              <option value="">{t("org.spaceNone")}</option>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                <option key={n} value={String(n)}>
                  {n}
                </option>
              ))}
            </select>
          </label>

          <label className="space-edit-check">
            <input
              type="checkbox"
              checked={rememberMode}
              onChange={(e) => setRememberMode(e.target.checked)}
            />
            <span>{t("org.spaceRememberMode")}</span>
          </label>

          <div className="app-dialog-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              {t("common.cancel")}
            </button>
            <button type="submit" className="btn btn-primary" disabled={!name.trim()}>
              {t("common.save")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
