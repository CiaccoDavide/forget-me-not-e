/** Appearance: theme presets, fonts, accent override. */
import { setAndroidSystemBars } from "./androidBridge";

export const APP_THEMES = [
  "dark",
  "light",
  "midnight",
  "forest",
  "chalk",
  "contrast",
  "ocean",
  "slate",
  "ember",
  "nord",
  "rose",
  "sand",
  "paper",
  "dusk",
  "mist",
  "ivory",
  "graphite",
  "copper",
  "moss",
  "ink",
] as const;

export type AppTheme = (typeof APP_THEMES)[number];

export type ThemePresetMeta = {
  id: AppTheme;
  /** Ambient / shader path: light themes use static wash. */
  mode: "dark" | "light";
  /** Swatch colors for Settings chips (bg, accent). */
  swatch: [string, string];
  labelKey: string;
};

export const THEME_PRESETS: ThemePresetMeta[] = [
  {
    id: "dark",
    mode: "dark",
    swatch: ["#0c0e12", "#8eb4d8"],
    labelKey: "settings.themeDark",
  },
  {
    id: "light",
    mode: "light",
    swatch: ["#f3efe6", "#2f5f8a"],
    labelKey: "settings.themeLight",
  },
  {
    id: "midnight",
    mode: "dark",
    swatch: ["#070b14", "#6ea8ff"],
    labelKey: "settings.themeMidnight",
  },
  {
    id: "forest",
    mode: "dark",
    swatch: ["#0c1210", "#7dba8e"],
    labelKey: "settings.themeForest",
  },
  {
    id: "chalk",
    mode: "light",
    swatch: ["#eceef1", "#3d5a80"],
    labelKey: "settings.themeChalk",
  },
  {
    id: "contrast",
    mode: "dark",
    swatch: ["#000000", "#ffe566"],
    labelKey: "settings.themeContrast",
  },
  {
    id: "ocean",
    mode: "dark",
    swatch: ["#071218", "#3db8c5"],
    labelKey: "settings.themeOcean",
  },
  {
    id: "slate",
    mode: "dark",
    swatch: ["#12151a", "#9aa7b8"],
    labelKey: "settings.themeSlate",
  },
  {
    id: "ember",
    mode: "dark",
    swatch: ["#140c0a", "#e08a5a"],
    labelKey: "settings.themeEmber",
  },
  {
    id: "nord",
    mode: "dark",
    swatch: ["#2e3440", "#88c0d0"],
    labelKey: "settings.themeNord",
  },
  {
    id: "rose",
    mode: "dark",
    swatch: ["#140f14", "#d48aa8"],
    labelKey: "settings.themeRose",
  },
  {
    id: "sand",
    mode: "light",
    swatch: ["#f2ebe0", "#2f6f6a"],
    labelKey: "settings.themeSand",
  },
  {
    id: "paper",
    mode: "light",
    swatch: ["#f7f4ef", "#1f3a5f"],
    labelKey: "settings.themePaper",
  },
  {
    id: "dusk",
    mode: "dark",
    swatch: ["#16131f", "#a78bfa"],
    labelKey: "settings.themeDusk",
  },
  {
    id: "mist",
    mode: "light",
    swatch: ["#e8eef4", "#3a5f7a"],
    labelKey: "settings.themeMist",
  },
  {
    id: "ivory",
    mode: "light",
    swatch: ["#f5f6f2", "#2d6a62"],
    labelKey: "settings.themeIvory",
  },
  {
    id: "graphite",
    mode: "dark",
    swatch: ["#1a1c1f", "#8a9aab"],
    labelKey: "settings.themeGraphite",
  },
  {
    id: "copper",
    mode: "dark",
    swatch: ["#1a1210", "#c48a5a"],
    labelKey: "settings.themeCopper",
  },
  {
    id: "moss",
    mode: "dark",
    swatch: ["#121610", "#8faf70"],
    labelKey: "settings.themeMoss",
  },
  {
    id: "ink",
    mode: "dark",
    swatch: ["#0a1018", "#4ec4d9"],
    labelKey: "settings.themeInk",
  },
];

export function normalizeTheme(value: string | null | undefined): AppTheme {
  const v = value?.trim().toLowerCase();
  if (v && (APP_THEMES as readonly string[]).includes(v)) {
    return v as AppTheme;
  }
  return "dark";
}

export function themeMode(theme: AppTheme): "dark" | "light" {
  return THEME_PRESETS.find((p) => p.id === theme)?.mode ?? "dark";
}

/** localStorage key for pre-paint theme bootstrap in `index.html`. */
export const APPEARANCE_BOOT_KEY = "fmn.appearanceBoot";

export type AppearanceBootCache = {
  theme: AppTheme;
  themeMode: "dark" | "light";
  bg: string;
};

export function themeBootBg(theme: AppTheme): string {
  return THEME_PRESETS.find((p) => p.id === theme)?.swatch[0] ?? "#0c0e12";
}

function persistAppearanceBoot(theme: AppTheme) {
  try {
    const payload: AppearanceBootCache = {
      theme,
      themeMode: themeMode(theme),
      bg: themeBootBg(theme),
    };
    localStorage.setItem(APPEARANCE_BOOT_KEY, JSON.stringify(payload));
  } catch {
    /* private mode / quota */
  }
}

export const UI_FONTS = [
  {
    id: "geist",
    stack: '"Geist", "Segoe UI", sans-serif',
    labelKey: "settings.fontGeist",
  },
  {
    id: "system",
    stack: 'system-ui, -apple-system, "Segoe UI", sans-serif',
    labelKey: "settings.fontSystem",
  },
  {
    id: "humanist",
    stack: 'Verdana, "Segoe UI", Tahoma, sans-serif',
    labelKey: "settings.fontHumanist",
  },
] as const;

export const EDITOR_FONTS = [
  {
    id: "geist-mono",
    stack: '"Geist Mono", ui-monospace, monospace',
    labelKey: "settings.fontGeistMono",
  },
  {
    id: "system-mono",
    stack: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    labelKey: "settings.fontSystemMono",
  },
  {
    id: "serif",
    stack: 'Georgia, "Iowan Old Style", "Times New Roman", serif',
    labelKey: "settings.fontSerif",
  },
  {
    id: "sans",
    stack: '"Geist", system-ui, sans-serif',
    labelKey: "settings.fontEditorSans",
  },
] as const;

/** Markdown preview body font (not chrome / CodeMirror). */
export const PREVIEW_FONTS = [
  {
    id: "default",
    /** Inherit UI sans via CSS `var(--font-sans)`. */
    stack: "var(--font-sans)",
    labelKey: "settings.fontPreviewDefault",
  },
  {
    id: "opendyslexic",
    stack: '"OpenDyslexic", var(--font-sans)',
    labelKey: "settings.fontOpenDyslexic",
  },
] as const;

export type UiFontId = (typeof UI_FONTS)[number]["id"];
export type EditorFontId = (typeof EDITOR_FONTS)[number]["id"];
export type PreviewFontId = (typeof PREVIEW_FONTS)[number]["id"];

export function normalizeUiFont(value: string | null | undefined): UiFontId {
  const v = value?.trim().toLowerCase();
  if (UI_FONTS.some((f) => f.id === v)) return v as UiFontId;
  return "geist";
}

export function normalizeEditorFont(
  value: string | null | undefined,
): EditorFontId {
  const v = value?.trim().toLowerCase();
  if (EDITOR_FONTS.some((f) => f.id === v)) return v as EditorFontId;
  return "geist-mono";
}

export function normalizePreviewFont(
  value: string | null | undefined,
): PreviewFontId {
  const v = value?.trim().toLowerCase();
  if (PREVIEW_FONTS.some((f) => f.id === v)) return v as PreviewFontId;
  return "default";
}

const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function normalizeAccentColor(
  value: string | null | undefined,
): string | null {
  if (value == null) return null;
  const raw = value.trim();
  if (!raw) return null;
  if (!HEX_RE.test(raw)) return null;
  if (raw.length === 4) {
    const r = raw[1]!;
    const g = raw[2]!;
    const b = raw[3]!;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return raw.toLowerCase();
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const n = normalizeAccentColor(hex);
  if (!n) return null;
  return {
    r: parseInt(n.slice(1, 3), 16),
    g: parseInt(n.slice(3, 5), 16),
    b: parseInt(n.slice(5, 7), 16),
  };
}

const ACCENT_VARS = [
  "--accent",
  "--accent-soft",
  "--accent-fill",
  "--accent-fill-strong",
  "--accent-border",
  "--accent-border-soft",
  "--cm-active-line",
  "--cm-search-match",
  "--cm-search-selected",
  "--cm-selection-match",
  "--cm-link",
  "--cm-url",
] as const;

function clearAccentOverrides(el: HTMLElement) {
  for (const key of ACCENT_VARS) {
    el.style.removeProperty(key);
  }
}

function applyAccentOverride(el: HTMLElement, hex: string) {
  const rgb = hexToRgb(hex);
  if (!rgb) {
    clearAccentOverrides(el);
    return;
  }
  const { r, g, b } = rgb;
  const rgba = (a: number) => `rgba(${r}, ${g}, ${b}, ${a})`;
  el.style.setProperty("--accent", hex);
  el.style.setProperty("--accent-soft", rgba(0.14));
  el.style.setProperty("--accent-fill", rgba(0.18));
  el.style.setProperty("--accent-fill-strong", rgba(0.28));
  el.style.setProperty("--accent-border", rgba(0.4));
  el.style.setProperty("--accent-border-soft", rgba(0.22));
  el.style.setProperty("--cm-active-line", rgba(0.05));
  el.style.setProperty("--cm-search-match", rgba(0.28));
  el.style.setProperty("--cm-search-selected", rgba(0.5));
  el.style.setProperty("--cm-selection-match", rgba(0.16));
  el.style.setProperty("--cm-link", hex);
  el.style.setProperty("--cm-url", hex);
}

export type UiDensity = "comfortable" | "compact";

export type AppearanceOpts = {
  theme: AppTheme;
  uiFont?: UiFontId | string | null;
  editorFont?: EditorFontId | string | null;
  previewFont?: PreviewFontId | string | null;
  accentColor?: string | null;
  density?: UiDensity | string | null;
};

export function normalizeDensity(
  value: string | null | undefined,
): UiDensity {
  return value?.trim().toLowerCase() === "compact" ? "compact" : "comfortable";
}

/** Apply theme preset + optional fonts/accent/density to the document root. */
export function applyAppearance(opts: AppearanceOpts) {
  const theme = normalizeTheme(opts.theme);
  const uiFont = normalizeUiFont(opts.uiFont);
  const editorFont = normalizeEditorFont(opts.editorFont);
  const previewFont = normalizePreviewFont(opts.previewFont);
  const accent = normalizeAccentColor(opts.accentColor ?? null);
  const density = normalizeDensity(opts.density);

  const el = document.documentElement;
  el.dataset.theme = theme;
  el.dataset.themeMode = themeMode(theme);
  el.dataset.uiFont = uiFont;
  el.dataset.editorFont = editorFont;
  el.dataset.previewFont = previewFont;
  el.dataset.density = density;
  if (accent) el.dataset.accentColor = accent;
  else delete el.dataset.accentColor;

  const uiStack =
    UI_FONTS.find((f) => f.id === uiFont)?.stack ?? UI_FONTS[0].stack;
  const editorStack =
    EDITOR_FONTS.find((f) => f.id === editorFont)?.stack ??
    EDITOR_FONTS[0].stack;
  const previewStack =
    PREVIEW_FONTS.find((f) => f.id === previewFont)?.stack ??
    PREVIEW_FONTS[0].stack;

  el.style.setProperty("--font-sans", uiStack);
  el.style.setProperty("--font-editor", editorStack);
  el.style.setProperty("--font-preview", previewStack);
  // Chrome mono labels stay Geist Mono unless editor is mono-ish.
  if (editorFont === "geist-mono" || editorFont === "system-mono") {
    el.style.setProperty("--font-mono", editorStack);
  } else {
    el.style.setProperty(
      "--font-mono",
      '"Geist Mono", ui-monospace, monospace',
    );
  }

  if (accent) applyAccentOverride(el, accent);
  else clearAccentOverrides(el);

  persistAppearanceBoot(theme);
  el.style.colorScheme = themeMode(theme);
  setAndroidSystemBars(themeMode(theme)); // #189
  el.style.backgroundColor = themeBootBg(theme);
  if (document.body) {
    document.body.style.backgroundColor = themeBootBg(theme);
  }
}

/** Theme-only apply; keeps current fonts/accent from dataset. */
export function applyTheme(theme: AppTheme) {
  const el = document.documentElement;
  applyAppearance({
    theme,
    uiFont: el.dataset.uiFont,
    editorFont: el.dataset.editorFont,
    previewFont: el.dataset.previewFont,
    accentColor: el.dataset.accentColor ?? null,
  });
}

/** How the active theme is chosen (#123). */
export type ThemePolicy = "fixed" | "system" | "schedule";

export function normalizeThemePolicy(
  value: string | null | undefined,
): ThemePolicy {
  const v = value?.trim().toLowerCase();
  if (v === "system" || v === "schedule") return v;
  return "fixed";
}

/** HH:MM local time → minutes from midnight; invalid → null. */
export function parseScheduleHm(value: string | null | undefined): number | null {
  const m = value?.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

export function formatScheduleHm(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export type ThemeResolutionInput = {
  policy: ThemePolicy;
  /** Fixed-mode preset (also legacy single theme). */
  theme: AppTheme;
  lightTheme: AppTheme;
  darkTheme: AppTheme;
  /** Prefer dark when policy is system. */
  prefersDark: boolean;
  /** Minutes from local midnight. */
  nowMinutes: number;
  /** Local time when light preset starts (inclusive). */
  scheduleLightAt: number;
  /** Local time when dark preset starts (inclusive). */
  scheduleDarkAt: number;
};

/**
 * Resolve which preset is active for the current policy (#123).
 * Schedule: from lightAt until darkAt → light; otherwise dark.
 * If lightAt === darkAt, treat as always darkTheme.
 */
export function resolveActiveTheme(input: ThemeResolutionInput): AppTheme {
  const light = normalizeTheme(input.lightTheme);
  const dark = normalizeTheme(input.darkTheme);
  if (input.policy === "fixed") return normalizeTheme(input.theme);
  if (input.policy === "system") return input.prefersDark ? dark : light;
  const { scheduleLightAt: lightAt, scheduleDarkAt: darkAt, nowMinutes } = input;
  if (lightAt === darkAt) return dark;
  if (lightAt < darkAt) {
    return nowMinutes >= lightAt && nowMinutes < darkAt ? light : dark;
  }
  return nowMinutes >= lightAt || nowMinutes < darkAt ? light : dark;
}

export function systemPrefersDark(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return true;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function localNowMinutes(d = new Date()): number {
  return d.getHours() * 60 + d.getMinutes();
}
