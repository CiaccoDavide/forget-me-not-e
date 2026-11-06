import type { MutableRefObject } from "react";
import { useTranslation } from "react-i18next";
import { AudioMeters } from "./AudioMeters";
import type { CaptureGraph, LevelSnapshot } from "./captureGraph";

type Props = {
  graphRef: MutableRefObject<CaptureGraph | null>;
  level: LevelSnapshot;
  active: boolean;
  transcript: string;
  pending?: boolean;
  status?: string | null;
  className?: string;
};

export function LiveListenHud({
  graphRef,
  level,
  active,
  transcript,
  pending,
  status,
  className,
}: Props) {
  const { t } = useTranslation();
  const text =
    transcript.trim() ||
    status ||
    (active ? t("dictation.liveOnDevice") : "");

  return (
    <div
      className={`live-listen-hud${className ? ` ${className}` : ""}`}
      role="status"
      aria-live="polite"
    >
      <div className="live-listen-transcript">
        {text}
        {pending ? " …" : ""}
      </div>
      {active && (
        <AudioMeters
          graphRef={graphRef}
          level={level}
          active={active}
          compact
        />
      )}
    </div>
  );
}
