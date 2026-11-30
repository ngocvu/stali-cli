import path from "path";
import { SyncerResult } from "../../types";
import { restoreToolConfig } from "./common";
import { CorruptConfigError } from "../../utils/file";
import { resolveToolConfigPath, clineDataDir } from "./paths";
import type { SyncOptions } from "./sync-options";
import { resolveSyncUrls } from "./sync-options";
import { patchJsoncFile, readJsonFileDetailed } from "../../utils/file";
import { createTimestampBackup } from "../../utils/backup";

export const CLINE_CONFIG_PATH = path.join(clineDataDir(), "settings", "providers.json");

async function clinePath(): Promise<string> {
  const info = await resolveToolConfigPath("cline");
  return info?.chosen ?? CLINE_CONFIG_PATH;
}

export async function patchClineSettings(
  apiKey: string,
  model = "",
  syncOptions?: SyncOptions
): Promise<SyncerResult> {
  const configPath = await clinePath();
  try {
    const urls = resolveSyncUrls(syncOptions);
    const backupPath = await createTimestampBackup(configPath);
    const read = await readJsonFileDetailed<Record<string, any>>(configPath);
    if (read.corrupt) throw new CorruptConfigError(configPath);
    const data = read.data ?? {};
    const entry = data.providers?.anthropic ?? {};
    const settings: Record<string, unknown> = {
      ...(entry.settings ?? {}),
      provider: "anthropic",
      apiKey: apiKey.trim(),
      baseUrl: urls.anthropicBaseUrl,
    };
    if (model) settings.model = model;
    const set: Array<{ path: (string | number)[]; value: unknown }> = [
      {
        path: ["providers", "anthropic"],
        value: {
          ...entry,
          settings,
          updatedAt: new Date().toISOString(),
          tokenSource: "manual",
        },
      },
      { path: ["lastUsedProvider"], value: "anthropic" },
    ];
    if (data.version !== 1) set.unshift({ path: ["version"], value: 1 });
    if (!data.modes) set.push({ path: ["modes"], value: {} });
    const ok = await patchJsoncFile(configPath, { set });
    if (!ok) throw new CorruptConfigError(configPath);
    return {
      toolId: "cline",
      toolName: "Cline (VS Code)",
      success: true,
      message: "Cấu hình Cline (VS Code) thành công!",
      configPath,
      backupPath: backupPath || undefined,
    };
  } catch (e: any) {
    return {
      toolId: "cline",
      toolName: "Cline (VS Code)",
      success: false,
      message: "Lỗi cấu hình Cline (VS Code)",
      configPath,
      error: e?.message || String(e),
    };
  }
}

export async function resetClineSettings(): Promise<SyncerResult> {
  return restoreToolConfig(await clinePath());
}
