import { readTextFile } from "./config";

const STYLE_ID = "fmn-custom-css";

/** Load or clear user CSS variables from an absolute file path. */
export async function applyCustomCss(path: string | null): Promise<void> {
  const existing = document.getElementById(STYLE_ID);
  if (!path?.trim()) {
    existing?.remove();
    return;
  }
  try {
    const css = await readTextFile(path.trim());
    let el = existing as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement("style");
      el.id = STYLE_ID;
      document.head.appendChild(el);
    }
    el.textContent = css;
  } catch {
    existing?.remove();
  }
}
