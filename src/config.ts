import * as os from "node:os";
import * as path from "node:path";
import * as vscode from "vscode";

export const CONFIG_SECTION = "firefoxTranslate";
export const DEFAULT_RECORDS_URL =
  "https://firefox.settings.services.mozilla.com/v1/buckets/main/collections/translations-models-v2/records";
export const DEFAULT_ATTACHMENTS_BASE_URL = "https://firefox-settings-attachments.cdn.mozilla.net";
export const DEFAULT_IDLE_UNLOAD_MINUTES = 10;
export const DEFAULT_DOWNLOAD_TIMEOUT_SECONDS = 300;

export interface FirefoxConfig {
  cacheDir: string;
  recordsUrl: string;
  attachmentsBaseUrl: string;
  idleUnloadMinutes: number;
  downloadTimeoutSeconds: number;
}

export function readConfig(context: vscode.ExtensionContext): FirefoxConfig {
  const configuration = vscode.workspace.getConfiguration(CONFIG_SECTION);
  const configuredCacheDir = (configuration.get<string>("cacheDir", "") || "").trim();

  return {
    cacheDir: configuredCacheDir
      ? expandHome(configuredCacheDir)
      : path.join(context.globalStorageUri.fsPath, "models"),
    recordsUrl:
      (configuration.get<string>("recordsUrl", "") || "").trim() || DEFAULT_RECORDS_URL,
    attachmentsBaseUrl:
      (configuration.get<string>("attachmentsBaseUrl", "") || "").trim().replace(/\/+$/, "") ||
      DEFAULT_ATTACHMENTS_BASE_URL,
    idleUnloadMinutes: configuration.get<number>("idleUnloadMinutes", DEFAULT_IDLE_UNLOAD_MINUTES),
    downloadTimeoutSeconds: configuration.get<number>(
      "downloadTimeoutSeconds",
      DEFAULT_DOWNLOAD_TIMEOUT_SECONDS,
    ),
  };
}

function expandHome(value: string): string {
  if (value === "~") {
    return os.homedir();
  }
  if (value.startsWith("~/") || value.startsWith("~\\")) {
    return path.join(os.homedir(), value.slice(2));
  }
  return value;
}
