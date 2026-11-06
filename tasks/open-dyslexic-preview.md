# OpenDyslexic preview font

**Status:** planned  
**Priority:** P3  
**Size:** S  
**Category:** Platform feel  
**Bundle:** —  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Make markdown preview easier to read for dyslexia-friendly typography without changing the source editor.

## Surface

Settings → Fonts (or Appearance): choose **Preview font** = Default | OpenDyslexic. Applies to `.markdown-preview` (split + readable mode + HTML export optional). Source CodeMirror keeps the existing editor stack unless we later add a matching option.

## Non-goals

- Replacing all UI chrome with OpenDyslexic
- Cloud font CDN (ship the OFL font in-app)
- Auto-detect dyslexia / system accessibility profiles

## Reuse in codebase

- Settings fonts section — [`src/app/SettingsPanel.tsx`](../src/app/SettingsPanel.tsx)
- Appearance / prefs persistence — [`src/app/appearance.ts`](../src/app/appearance.ts), vault or app config
- Preview root — [`src/editor/MarkdownPreview.tsx`](../src/editor/MarkdownPreview.tsx), `--font-sans` / readable CSS in [`src/ui/shell.css`](../src/ui/shell.css)

## Plan

1. Vendor OpenDyslexic (OFL) under `src/assets/fonts/` (or `public/fonts/`); `@font-face` in shell CSS.
2. Pref: `previewFont: "default" | "opendyslexic"` (app config or settings JSON).
3. Settings select + apply `data-preview-font` (or CSS var) on preview / readable root.
4. i18n labels; optional: use same font in HTML export when preview font is OpenDyslexic.

## Acceptance criteria

- [ ] Preview switches immediately after Settings save; survives reload.
- [ ] Editor / chrome fonts unchanged.
- [ ] Font files local (no network fetch).

## Test plan

- [ ] Manual: Default ↔ OpenDyslexic in split + readable mode.
- [ ] Confirm license file / attribution present next to the font.

## Depends / unlocks

- Independent polish; pairs with existing font-size prefs.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry + version bump
- [ ] Check off DESIDERATA
