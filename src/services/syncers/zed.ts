import path from "path";
import os from "os";
import { SyncerResult } from "../../types";
import { patchJsoncFile, readJsonFileDetailed } from "../../utils/file";
import { createTimestampBackup } from "../../utils/backup";
import { STALI_PROVIDER_ID } from "../../constants/tool-providers";
import { CorruptConfigError } from "../../utils/file";
import { resolveToolConfigPath } from "./paths";
import type { SyncOptions } from "./sync-options";
import { resolveSyncUrls } from "./sync-options";

export const ZED_API_KEY_ENV = `${STALI_PROVIDER_ID.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}_API_KEY`;

export function zedSettingsPath(): string {
  if (process.platform === "win32") {
    const appData = process.env.APPDATA?.trim() || path.join(os.homedir(), "AppData", "Roaming");
    return path.join(appData, "Zed", "settings.json");
  }
  const base = process.env.XDG_CONFIG_HOME?.trim() || path.join(os.homedir(), ".config");
  return path.join(base, "zed", "settings.json");
}

export const ZED_CONFIG_PATH = zedSettingsPath();

async function zedPath(): Promise<string> {
  const info = await resolveToolConfigPath("zed");
  return info?.chosen ?? ZED_CONFIG_PATH;
}

export async function patchZedSettings(
  _apiKey: string,
  model = "claude-fable-5",
  syncOptions?: SyncOptions
): Promise<SyncerResult> {
  const urls = resolveSyncUrls(syncOptions);
  const configPath = await zedPath();
  const modelId = model.trim() || "claude-fable-5";
  try {
    const backupPath = await createTimestampBackup(configPath);
    const read = await readJsonFileDetailed<Record<string, any>>(configPath);
    if (read.corrupt) throw new CorruptConfigError(configPath);
    const prior = read.data?.language_models?.openai_compatible?.[STALI_PROVIDER_ID]?.available_models;
    const kept = (Array.isArray(prior) ? prior : []).filter((m: any) => m && m.name !== modelId);
    const ok = await patchJsoncFile(configPath, {
      set: [
        {
          path: ["language_models", "openai_compatible", STALI_PROVIDER_ID],
          value: {
            api_url: urls.openAiBaseUrl,
            available_models: [
              {
                name: modelId,
                display_name: modelId,
                max_tokens: 200000,
                max_output_tokens: 32000,
                capabilities: { tools: true, images: false, parallel_tool_calls: false, prompt_cache_key: false },
              },
              ...kept,
            ],
          },
        },
        { path: ["agent", "default_model"], value: { provider: STALI_PROVIDER_ID, model: modelId } },
      ],
    });
    if (!ok) throw new CorruptConfigError(configPath);
    return {
      toolId: "zed",
      toolName: "Zed",
      success: true,
      message:
        `Đã ghi cấu hình Zed (${configPath}). Zed không lưu khoá trong settings.json — đặt biến môi trường ` +
        `${ZED_API_KEY_ENV}=<sk-stali-...> (hoặc nhập khoá trong Agent Panel > Settings > ${STALI_PROVIDER_ID}) rồi khởi động lại Zed.`,
      configPath,
      backupPath: backupPath || undefined,
    };
  } catch (e: any) {
    return {
      toolId: "zed",
      toolName: "Zed",
      success: false,
      message: "Lỗi cấu hình Zed",
      configPath,
      error: e?.message || String(e),
    };
  }
}

export async function resetZedSettings(): Promise<SyncerResult> {
  try {
    const configPath = await zedPath();
    const read = await readJsonFileDetailed<Record<string, any>>(configPath);
    if (read.corrupt) throw new CorruptConfigError(configPath);
    const data = read.data ?? {};
    const remove: (string | number)[][] = [];
    if (data.language_models?.openai_compatible?.[STALI_PROVIDER_ID]) {
      remove.push(["language_models", "openai_compatible", STALI_PROVIDER_ID]);
    }
    if (data.agent?.default_model?.provider === STALI_PROVIDER_ID) remove.push(["agent", "default_model"]);
    if (remove.length === 0) {
      return {
        toolId: "zed",
        toolName: "Zed",
        success: true,
        message: "Zed chưa có provider Stali — không có gì để reset.",
        configPath,
      };
    }
    const backupPath = await createTimestampBackup(configPath);
    const ok = await patchJsoncFile(configPath, { remove });
    if (!ok) throw new CorruptConfigError(configPath);
    return {
      toolId: "zed",
      toolName: "Zed",
      success: true,
      message: "Đã gỡ provider Stali khỏi Zed!",
      configPath,
      backupPath: backupPath || undefined,
    };
  } catch (e: any) {
    return {
      toolId: "zed",
      toolName: "Zed",
      success: false,
      message: "Lỗi khi reset Zed",
      error: e?.message || String(e),
    };
  }
}
