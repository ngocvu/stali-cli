import path from "path";
import os from "os";
import { SyncerResult } from "../../types";
import { patchJsoncFile, readJsonFile } from "../../utils/file";
import { isStaliLikeUrl } from "../../utils/stali-urls";
import { createTimestampBackup } from "../../utils/backup";
import { restoreToolConfig } from "./common";
import { resolveToolConfigPath } from "./paths";
import type { SyncOptions } from "./sync-options";
import { resolveSyncUrls } from "./sync-options";

export const QWEN_ENV_KEY = "STALI_API_KEY";

export const QWEN_CONFIG_PATH = path.join(os.homedir(), ".qwen", "settings.json");

async function qwenPath(): Promise<string> {
  const info = await resolveToolConfigPath("qwen");
  return info?.chosen ?? QWEN_CONFIG_PATH;
}

export async function patchQwenSettings(
  apiKey: string,
  model = "stali/qwen3-codex",
  syncOptions?: SyncOptions
): Promise<SyncerResult> {
  const urls = resolveSyncUrls(syncOptions);
  const configPath = await qwenPath();
  const key = apiKey.trim();

  try {
    const backupPath = await createTimestampBackup(configPath);

    const existing = await readJsonFile<any>(configPath);
    const otherModels = (
      Array.isArray(existing?.modelProviders?.openai) ? existing.modelProviders.openai : []
    ).filter((m: any) => m?.envKey !== QWEN_ENV_KEY);
    const auth = existing?.security?.auth;

    const remove: Array<(string | number)[]> = [["providerProtocol", "stali"]];
    if (typeof auth?.apiKey === "string" && auth.apiKey.startsWith("sk-stali-")) {
      remove.push(["security", "auth", "apiKey"]);
    }
    if (isStaliLikeUrl(auth?.baseUrl)) remove.push(["security", "auth", "baseUrl"]);

    const ok = await patchJsoncFile(configPath, {
      set: [
        { path: ["env", QWEN_ENV_KEY], value: key },
        {
          path: ["modelProviders", "openai"],
          value: [
            ...otherModels,
            { id: model, name: model, envKey: QWEN_ENV_KEY, baseUrl: urls.openAiBaseUrl },
          ],
        },
        { path: ["security", "auth", "selectedType"], value: "openai" },
        { path: ["model", "name"], value: model },
        { path: ["model", "baseUrl"], value: urls.openAiBaseUrl },
      ],
      remove,
    });
    if (!ok) {
      return {
        toolId: "qwen",
        toolName: "Qwen Code",
        success: false,
        message: "settings.json hỏng định dạng — KHÔNG ghi đè để tránh mất cấu hình",
        configPath,
        backupPath: backupPath || undefined,
        error: `File ${configPath} không parse được. Sửa tay hoặc sao lưu rồi xoá, sau đó chạy lại.`,
      };
    }

    return {
      toolId: "qwen",
      toolName: "Qwen Code",
      success: true,
      message: `Cấu hình Qwen Code thành công! (${configPath})`,
      configPath,
      backupPath: backupPath || undefined,
    };
  } catch (e: any) {
    return {
      toolId: "qwen",
      toolName: "Qwen Code",
      success: false,
      message: "Lỗi cấu hình Qwen Code",
      configPath,
      error: e?.message || String(e),
    };
  }
}

export async function resetQwenSettings(): Promise<SyncerResult> {
  return restoreToolConfig(await qwenPath());
}
