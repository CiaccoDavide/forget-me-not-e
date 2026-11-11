# Android privacy note

Short in-repo note for installers and store forms (#150). Not legal counsel.

## Defaults

- **No telemetry.** The app does not phone home usage analytics, crash reports, or advertising IDs.
- **Vault on device.** Notes live as markdown under the app-private `Vaults/` folder (ADR-0011). Uninstall deletes them unless you exported a zip.
- **App meta** (settings, boards, SRS, Assist history, …) stays under `.forgetmenote/` inside the vault — same as desktop.
- **Cleartext HTTP** is off in release builds (`usesCleartextTraffic=false`).

## Network the app may use (opt-in or feature-gated)

| Feature | When | Destinations (examples) |
| --- | --- | --- |
| Sync | User configures a remote | Your Git host (HTTPS) |
| Weather map | Mode enabled | RainViewer, NASA GIBS, Open-Meteo |
| News | Mode enabled | Feed URLs the user configured |
| Model downloads | User starts a download | Upstream model hosts configured in-app |
| Web snippets / opener | User opens a link | The destination URL |
| Update check | Later (#150 follow-up) | GitHub Releases API |

Nothing in that table runs as silent background telemetry. Features that need the network stay off until the user turns them on or acts.

## Permissions (current first ship)

- `INTERNET` — for the optional network features above.
- Notification permission — only when scheduled due-task alerts are used (#143).
- `CAMERA` / `RECORD_AUDIO` — declared for capture (#144); requested in-context by the WebView when used. Not used for cloud STT/TTS.

Contacts and location are not requested. On-device AI (ADR-0013) keeps speech and Assist local; no OS cloud STT/TTS fallback (ADR-0008).

`android:allowBackup` is **false** so cloud/device backups do not copy the vault out of app-private storage without an explicit zip export.

## Signing & upgrades

Losing the upload keystore means users must uninstall and reinstall to get updates from a new key — vaults in app storage are wiped on uninstall. Prefer exporting a vault zip before switching keys. Upgrade installs with the same `applicationId` (`com.davidecondense.forgetmenote`) and signing key keep vaults and settings.

**Keystore recovery (maintainer):** keep the upload `.jks` + passwords offline (password manager + offline copy). CI may hold the same secrets; never commit them. If the key is lost, cut a new `applicationId` or accept a clean reinstall for every user — there is no Play “key reset” for sideloaded APKs.
