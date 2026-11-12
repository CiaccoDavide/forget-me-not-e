/** CSP-safe news thumbnail via convertFileSrc; hide on load failure. */
import { convertFileSrc } from "@tauri-apps/api/core";
import { useState } from "react";

type Props = {
  path: string | null | undefined;
  ariaLabel: string;
  onOpen: () => void;
  /** Extra class on the `<img>` (e.g. brief vs news sizing). */
  imgClassName?: string;
  btnClassName?: string;
};

export function NewsThumb({
  path,
  ariaLabel,
  onOpen,
  imgClassName = "news-card-thumb",
  btnClassName = "news-card-thumb-btn",
}: Props) {
  const [failed, setFailed] = useState(false);
  if (!path || failed) return null;
  return (
    <button
      type="button"
      className={btnClassName}
      onClick={onOpen}
      aria-label={ariaLabel}
    >
      <img
        className={imgClassName}
        src={convertFileSrc(path)}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
      />
    </button>
  );
}
