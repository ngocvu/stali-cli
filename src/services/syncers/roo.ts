import path from "path";
import { SyncerResult } from "../../types";
import { restoreToolConfig } from "./common";
import { CorruptConfigError } from "../../utils/file";
import {
  resolveToolConfigPath,
  ideUserDirs,
  readRooAutoImportPointer,
  ROO_AUTO_IMPORT_KEY,
  ROO_DEFAULT_IMPORT_PATH,
} from "./paths";
import type { SyncOptions } from "./sync-options";
import { resolveSyncUrls } from "./sync-options";
import { patchJsoncFile, readJsonFileDetailed } from "../../utils/file";
import { createTimestampBackup } from "../../utils/backup";

export const ROO_CONFIG_PATH = ROO_DEFAULT_IMPORT_PATH();
export const ROO_PROFILE_NAME = "stali";

async function rooPath(): Promise<string> {
  const info = await resolveToolConfigPath("roo");
  return info?.chosen ?? ROO_CONFIG_PATH;
}

async function pointIdesAtImportFile(importPath: string): Promise<void> {
  const dirs = ideUserDirs();
  const installed = (
    await Promise.all(
      dirs.map(async (d) => ((await readJsonFileDetailed(path.join(d, "settings.json"))).exists ? d : null))
    )
  ).filter((d): d is string => d !== null);
  for (const dir of installed.length ? installed : dirs.slice(0, 1)) {
    const file = path.join(dir, "settings.json");
    const read = await readJsonFileDetailed<Record<string, unknown>>(file);
    if (read.corrupt || read.data?.[ROO_AUTO_IMPORT_KEY]) continue;
    await patchJsoncFile(file, { set: [{ path: [ROO_AUTO_IMPORT_KEY], value: importPath }] }, { secure: false });
  }
}

export async function patchRooSettings(
  apiKey: string,
  model = "claude-fable-5",
  syncOptions?: SyncOptions
): Promise<SyncerResult> {
  const configPath = await rooPath();
  try {
    const urls = resolveSyncUrls(syncOptions);
    const backupPath = await createTimestampBackup(configPath);
    const read = await readJsonFileDetailed<Record<string, any>>(configPath);
    if (read.corrupt) throw new CorruptConfigError(configPath);
    const data = read.data ?? {};
    const profiles = data.providerProfiles ?? {};
    const old = profiles.apiConfigs?.[ROO_PROFILE_NAME] ?? {};
    const profile = {
      ...old,
      id: old.id ?? "stali-cli-profile",
      apiProvider: "anthropic",
      apiKey: apiKey.trim(),
      anthropicBaseUrl: urls.anthropicBaseUrl,
      apiModelId: model || old.apiModelId || "claude-fable-5",
    };
    const ok = await patchJsoncFile(configPath, {
      set: [
        { path: ["providerProfiles", "apiConfigs", ROO_PROFILE_NAME], value: profile },
        { path: ["providerProfiles", "currentApiConfigName"], value: ROO_PROFILE_NAME },
        ...(data.globalSettings ? [] : [{ path: ["globalSettings"], value: {} }]),
      ],
    });
    if (!ok) throw new CorruptConfigError(configPath);
    if (!readRooAutoImportPointer()) await pointIdesAtImportFile(configPath);
    return {
      toolId: "roo",
      toolName: "Roo Code (VS Code)",
      success: true,
      message: "Đã ghi file import Roo Code — khởi động lại VS Code để Roo nạp cấu hình.",
      configPath,
      backupPath: backupPath || undefined,
    };
  } catch (e: any) {
    return {
      toolId: "roo",
      toolName: "Roo Code (VS Code)",
      success: false,
      message: "Lỗi cấu hình Roo Code (VS Code)",
      configPath,
      error: e?.message || String(e),
    };
  }
}

export async function resetRooSettings(): Promise<SyncerResult> {
  return restoreToolConfig(await rooPath());
}
