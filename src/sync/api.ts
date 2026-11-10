import { invoke } from "@tauri-apps/api/core";

export type GitHubStatus = {
  loggedIn: boolean;
  login?: string | null;
  clientIdSet: boolean;
  clientId?: string | null;
  remote?: string | null;
  branch?: string | null;
  dirty: boolean;
  isRepo: boolean;
  vaultName?: string | null;
  /** `git status` failed (repo broken or locked), #54. */
  statusError?: string | null;
  /** Local commits not pushed yet: waiting while offline (#32). */
  ahead?: number;
};

export type DeviceLoginStart = {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  expiresIn: number;
  interval: number;
};

export type GitHubAuth = {
  accessToken: string;
  login?: string | null;
};

export type CreatedRepo = {
  htmlUrl: string;
  cloneUrl: string;
  fullName: string;
  private: boolean;
};

export function githubGetStatus(): Promise<GitHubStatus> {
  return invoke("github_get_status");
}

export function githubSetClientId(clientId: string): Promise<void> {
  return invoke("github_set_client_id", { clientId });
}

export function githubStartDeviceLogin(): Promise<DeviceLoginStart> {
  return invoke("github_start_device_login");
}

export function githubPollDeviceLogin(
  deviceCode: string,
): Promise<GitHubAuth | null> {
  return invoke("github_poll_device_login", { deviceCode });
}

export function githubWaitDeviceLogin(
  deviceCode: string,
  interval: number,
  expiresIn: number,
): Promise<GitHubAuth> {
  return invoke("github_wait_device_login", {
    deviceCode,
    interval,
    expiresIn,
  });
}

export function githubLogout(): Promise<void> {
  return invoke("github_logout");
}

export function githubSetRemote(url: string): Promise<void> {
  return invoke("github_set_remote", { url });
}

export function githubCreateRepo(
  name: string,
  privateRepo: boolean,
): Promise<CreatedRepo> {
  return invoke("github_create_repo", { name, private: privateRepo });
}

export type SyncOutcome = {
  message: string;
  pulled: boolean;
  pullSkipped: boolean;
  committed: boolean;
  pushed: boolean;
};

export function githubSync(): Promise<SyncOutcome> {
  return invoke("github_sync");
}

export type ConflictState = {
  rebaseInProgress: boolean;
  paths: string[];
};

export type ConflictSide = "ours" | "theirs";

export function githubConflictState(): Promise<ConflictState> {
  return invoke("github_conflict_state");
}

export function githubConflictCheckout(
  path: string,
  side: ConflictSide,
): Promise<void> {
  return invoke("github_conflict_checkout", { path, side });
}

export function githubShowStage(path: string, stage: number): Promise<string> {
  return invoke("github_show_stage", { path, stage });
}

export function githubRebaseContinue(): Promise<string> {
  return invoke("github_rebase_continue");
}

export function githubRebaseAbort(): Promise<void> {
  return invoke("github_rebase_abort");
}

export function githubAddPath(path: string): Promise<void> {
  return invoke("github_add_path", { path });
}

export function exportVaultZip(dest: string): Promise<string> {
  return invoke("export_vault_zip", { dest });
}

export type HtmlZipEntry = { name: string; html: string };

export function exportNotesHtmlZip(
  dest: string,
  entries: HtmlZipEntry[],
): Promise<string> {
  return invoke("export_notes_html_zip", { dest, entries });
}

export function getSyncIgnoreExtras(): Promise<string> {
  return invoke("get_sync_ignore_extras");
}

export function setSyncIgnoreExtras(extras: string): Promise<string> {
  return invoke("set_sync_ignore_extras", { extras });
}
