import path from "path";
import os from "os";
import { SyncerResult } from "../../types";
import { patchJsoncFile, readJsonFile } from "../../utils/file";
import { createTimestampBackup } from "../../utils/backup";
import { restoreToolConfig } from "./common";
import { resolveToolConfigPath } from "./paths";
import { isStaliLikeUrl } from "../../utils/stali-urls";
import type { SyncOptions } from "./sync-options";
import { resolveSyncUrls } from "./sync-options";

export const DROID_CONFIG_PATH = path.join(os.homedir(), ".droid", "config.json");

async function droidPath(): Promise<string> {
  const info = await resolveToolConfigPath("droid");
  return info?.chosen ?? path.join(os.homedir(), ".factory", "settings.json");
}

function droidDisplayName(modelId: string): string {
  return `Stali: ${modelId}`;
}

export async function patchDroidSettings(
  apiKey: string,
  model = "claude-fable-5",
  syncOptions?: SyncOptions
): Promise<SyncerResult> {
  const urls = resolveSyncUrls(syncOptions);
  const configPath = await droidPath();
  const key = apiKey.trim();
  const modelId = model.trim() || "claude-fable-5";

  try {
    const backupPath = await createTimestampBackup(configPath);

    const existing = await readJsonFile<any>(configPath);
    const prior: any[] = Array.isArray(existing?.customModels) ? existing.customModels : [];
    const kept = prior.filter((m) => m && !(m.model === modelId && isStaliLikeUrl(m.baseUrl, urls)));

    const entry = {
      model: modelId,
      displayName: droidDisplayName(modelId),
      provider: "generic-chat-completion-api",
      baseUrl: urls.openAiBaseUrl,
      apiKey: key,
    };

    const ok = await patchJsoncFile(configPath, {
      set: [{ path: ["customModels"], value: [entry, ...kept] }],
    });
    if (!ok) {
      return {
        toolId: "droid",
        toolName: "Droid CLI",
        success: false,
        message: "settings.json hỏng định dạng — KHÔNG ghi đè để tránh mất cấu hình",
        configPath,
        backupPath: backupPath || undefined,
        error: `File ${configPath} không parse được. Sửa tay hoặc sao lưu rồi xoá, sau đó chạy lại.`,
      };
    }

    return {
      toolId: "droid",
      toolName: "Droid CLI",
      success: true,
      message: `Cấu hình Droid CLI thành công! (${configPath})`,
      configPath,
      backupPath: backupPath || undefined,
    };
  } catch (e: any) {
    return {
      toolId: "droid",
      toolName: "Droid CLI",
      success: false,
      message: "Lỗi cấu hình Droid CLI",
      configPath,
      error: e?.message || String(e),
    };
  }
}

export async function resetDroidSettings(): Promise<SyncerResult> {
  return restoreToolConfig(await droidPath());
}
