import path from "path";
import os from "os";
import { SyncerResult } from "../../types";
import { CorruptConfigError, readJsonFileForWrite, writeJsonFile } from "../../utils/file";
import { createTimestampBackup } from "../../utils/backup";
import { STALI_PROVIDER_ID } from "../../constants/tool-providers";
import { resolveToolConfigPath } from "./paths";
import type { SyncOptions } from "./sync-options";
import { resolveSyncUrls } from "./sync-options";

export const CRUSH_PROVIDER_ID = STALI_PROVIDER_ID;

export const CRUSH_CONFIG_PATH = path.join(
  process.env.CRUSH_GLOBAL_CONFIG?.trim() ||
    path.join(process.env.XDG_CONFIG_HOME?.trim() || path.join(os.homedir(), ".config"), "crush"),
  "crush.json"
);

async function crushPath(): Promise<string> {
  const info = await resolveToolConfigPath("crush");
  return info?.chosen ?? CRUSH_CONFIG_PATH;
}

export async function patchCrushSettings(
  apiKey: string,
  model = "claude-fable-5",
  syncOptions?: SyncOptions
): Promise<SyncerResult> {
  const urls = resolveSyncUrls(syncOptions);
  const configPath = await crushPath();
  const modelId = model.trim() || "claude-fable-5";
  try {
    const backupPath = await createTimestampBackup(configPath);
    const { data } = await readJsonFileForWrite<Record<string, any>>(configPath);
    const old = data.providers?.[CRUSH_PROVIDER_ID] ?? {};
    const kept = (Array.isArray(old.models) ? old.models : []).filter((m: any) => m && m.id !== modelId);
    data.providers = {
      ...(data.providers ?? {}),
      [CRUSH_PROVIDER_ID]: {
        ...old,
        name: "Stali API",
        type: "openai-compat",
        base_url: urls.openAiBaseUrl,
        api_key: apiKey.trim(),
        models: [
          { id: modelId, name: modelId, context_window: 200000, default_max_tokens: 16384 },
          ...kept,
        ],
      },
    };
    const selection = { provider: CRUSH_PROVIDER_ID, model: modelId };
    data.models = {
      ...(data.models ?? {}),
      large: selection,
      small:
        !data.models?.small || data.models.small.provider === CRUSH_PROVIDER_ID
          ? selection
          : data.models.small,
    };
    await writeJsonFile(configPath, data);
    return {
      toolId: "crush",
      toolName: "Crush",
      success: true,
      message: `Cấu hình Crush thành công! (${configPath})`,
      configPath,
      backupPath: backupPath || undefined,
    };
  } catch (e: any) {
    return {
      toolId: "crush",
      toolName: "Crush",
      success: false,
      message: e instanceof CorruptConfigError ? "crush.json hỏng định dạng — KHÔNG ghi đè để tránh mất cấu hình" : "Lỗi cấu hình Crush",
      configPath,
      error: e?.message || String(e),
    };
  }
}

export async function resetCrushSettings(): Promise<SyncerResult> {
  try {
    const configPath = await crushPath();
    const backupPath = await createTimestampBackup(configPath);
    const { data } = await readJsonFileForWrite<Record<string, any>>(configPath);
    if (data.providers?.[CRUSH_PROVIDER_ID]) delete data.providers[CRUSH_PROVIDER_ID];
    for (const slot of ["large", "small"]) {
      if (data.models?.[slot]?.provider === CRUSH_PROVIDER_ID) delete data.models[slot];
    }
    await writeJsonFile(configPath, data);
    return {
      toolId: "crush",
      toolName: "Crush",
      success: true,
      message: "Đã reset cấu hình Crush về mặc định!",
      configPath,
      backupPath: backupPath || undefined,
    };
  } catch (e: any) {
    return {
      toolId: "crush",
      toolName: "Crush",
      success: false,
      message: "Lỗi khi reset Crush",
      error: e?.message || String(e),
    };
  }
}
