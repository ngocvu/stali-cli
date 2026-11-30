import path from "path";
import os from "os";
import { SyncerResult } from "../../types";
import { restoreToolConfig } from "./common";
import { CorruptConfigError } from "../../utils/file";
import { resolveToolConfigPath } from "./paths";
import type { SyncOptions } from "./sync-options";
import { resolveSyncUrls } from "./sync-options";
import type { StaliResolvedUrls } from "../../utils/stali-urls";
import { patchJsoncFile, readJsonFileDetailed } from "../../utils/file";
import { createTimestampBackup } from "../../utils/backup";

const XDG = () => process.env.XDG_CONFIG_HOME?.trim() || path.join(os.homedir(), ".config");

export const OPENCODE_CONFIG_PATH = path.join(XDG(), "opencode", "opencode.json");

async function opencodePath(): Promise<string> {
  const info = await resolveToolConfigPath("opencode");
  return info?.chosen ?? OPENCODE_CONFIG_PATH;
}

export async function patchOpenCodeFormatConfig(
  toolId: string,
  toolName: string,
  configPath: string,
  apiKey: string,
  model: string,
  urls: StaliResolvedUrls
): Promise<SyncerResult> {
  try {
    const backupPath = await createTimestampBackup(configPath);
    const read = await readJsonFileDetailed<Record<string, any>>(configPath);
    if (read.corrupt) throw new CorruptConfigError(configPath);
    const data = read.data ?? {};
    const old = data.provider?.stali ?? {};
    const stali = {
      ...old,
      npm: "@ai-sdk/openai-compatible",
      name: "Stali API",
      options: {
        ...(old.options ?? {}),
        baseURL: urls.openAiBaseUrl,
        apiKey: apiKey.trim(),
      },
      models: {
        ...(old.models ?? {}),
        [model]: { name: model },
      },
    };
    const ok = await patchJsoncFile(configPath, {
      set: [
        { path: ["provider", "stali"], value: stali },
        { path: ["model"], value: `stali/${model}` },
      ],
      remove: data.defaultProvider === "stali" ? [["defaultProvider"]] : [],
    });
    if (!ok) throw new CorruptConfigError(configPath);
    return {
      toolId,
      toolName,
      success: true,
      message: `Cấu hình ${toolName} thành công!`,
      configPath,
      backupPath: backupPath || undefined,
    };
  } catch (e: any) {
    return {
      toolId,
      toolName,
      success: false,
      message: `Lỗi cấu hình ${toolName}`,
      configPath,
      error: e?.message || String(e),
    };
  }
}

export async function patchOpenCodeSettings(
  apiKey: string,
  model = "gpt-5.6-sol",
  syncOptions?: SyncOptions
): Promise<SyncerResult> {
  return patchOpenCodeFormatConfig(
    "opencode",
    "OpenCode",
    await opencodePath(),
    apiKey,
    model || "gpt-5.6-sol",
    resolveSyncUrls(syncOptions)
  );
}

export async function resetOpenCodeSettings(): Promise<SyncerResult> {
  return restoreToolConfig(await opencodePath());
}
