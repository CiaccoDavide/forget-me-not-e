# Context capture

**Status:** shipped (1.8.0)  
**Priority:** P2  
**Size:** S–M  
**Category:** Capture & daily rhythm  
**Bundle:** Daily start  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Later recall how a scrap arrived.

## Surface

YAML frontmatter on tray/hotkey/clipboard capture: source, capturedAt, optional frontApp.

## Non-goals

- Accessibility/screen-recording entitlement sprawl
- Uploading context off-device
- Always-on window title (default off)

## Reuse in codebase

- Quick capture path
- frontmatter helpers if any
- Settings privacy toggles pattern

## Plan

1. Extend capture writer to merge frontmatter without clobbering user YAML.
2. Rust/OS best-effort frontmost app name; degrade to omit field.
3. Settings: “Stamp capture source” (on) + “Include frontmost app” (off).
4. Docs: privacy note in Settings help.

## Acceptance criteria

- [ ] Captures stay readable plain .md.
- [ ] Window title/app omitted when toggle off or API unavailable.
- [ ] Appending to existing Inbox merges stamps per block or per-file policy documented.

## Test plan

- [ ] Unit: frontmatter merge.
- [ ] Manual: tray capture with toggle on/off.

## Risks & open questions

- Appending to Inbox: prefer per-entry HTML comment or subheading stamp if whole-file YAML is wrong.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry under Unreleased / next version
- [ ] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
