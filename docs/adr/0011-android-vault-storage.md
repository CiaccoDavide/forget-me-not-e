# ADR-0011: Android vault storage (app-private Vaults/)

## Status

Accepted (#138). Parent: #135. Depends on ADR-0010.

## Context

Desktop vaults are arbitrary folders chosen with a native folder dialog. Android scoped storage breaks that: no reliable `~`, folder pickers are weak or URI-based, and `content://` trees would force a second FS abstraction through the Rust vault core.

Options from #138:

| | A. App-specific dir (`…/files/Vaults/…`) | B. SAF tree URI | C. `MANAGE_EXTERNAL_STORAGE` |
| --- | --- | --- | --- |
| Real paths (reuse vault FS) | yes | no | yes |
| Visible to Syncthing / file managers | limited | yes | yes |
| Play policy | fine | fine | review friction |
| Survives uninstall | **no** | yes | yes |

## Decision

**v1 = A.** Vaults live under the app data directory as `Vaults/<name>/` (Tauri `app.path().app_data_dir()` on Android, already injected in setup — #136).

- Create / open / delete by **name** in VaultGate when `folderPicker` is false.
- Desktop VaultGate and arbitrary paths are unchanged (`folderPicker` stays true).
- Notes remain plain markdown folders (ADR-0001). Portable **vault zip** import (VaultGate) and export (Settings) are the uninstall-/device-move path; option **C** (sideload / F-Droid shared storage) stays out of v1.
- **Uninstall deletes vaults.** The mobile VaultGate shows a permanent warning.

App-global meta stays in the same app data dir (config, logs, models) — not inside a vault.

## Consequences

- Sync / file-manager visibility of live vault folders stays weak; zip + Sync are the supported data-out paths (option C not in v1).
- `notify` watching stays stubbed on Android; the UI re-scans the open vault when the app becomes visible again.
- Pause / background: flush pending note saves on `visibilitychange` / `pagehide` so Android process death loses at most the debounce window.
