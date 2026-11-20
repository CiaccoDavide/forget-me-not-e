import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ShortcutKeys } from "../ui/ShortcutKeys";
import { getShortcutTips } from "./shortcuts";
import { useCapability } from "./platform";

const INTERVAL_MS = 6000;

type Props = {
  onOpenHelp: () => void;
  className?: string;
};

export function ShortcutTip({ onOpenHelp, className }: Props) {
  const { t } = useTranslation();
  const tips = getShortcutTips(t);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  // No keyboard (phones): shortcut tips are noise (#207).
  const physicalKeyboard = useCapability("physicalKeyboard");

  useEffect(() => {
    setIndex(0);
  }, [tips.length]);

  useEffect(() => {
    if (tips.length <= 1 || paused) return;
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;
    const id = window.setInterval(() => {
      setIndex((i) => (i + 1) % tips.length);
    }, INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [tips.length, paused]);

  if (!physicalKeyboard || tips.length === 0) return null;
  const tip = tips[index % tips.length];

  return (
    <button
      type="button"
      className={`shortcut-tip${className ? ` ${className}` : ""}`}
      onClick={onOpenHelp}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      aria-label={t("shortcuts.footerTipAria")}
      title={t("shortcuts.footerTipAria")}
    >
      <ShortcutKeys keys={tip.keys} />
      <span className="shortcut-tip-action">{tip.action}</span>
    </button>
  );
}
