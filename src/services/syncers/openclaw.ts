import path from "path";
import os from "os";
import { SyncerResult } from "../../types";
import { patchJsoncFile, readJsonFile } from "../../utils/file";
import { createTimestampBackup } from "../../utils/backup";
import { STALI_PROVIDER_ID } from "../../constants/tool-providers";
import { restoreToolConfig } from "./common";
import { resolveToolConfigPath } from "./paths";
import { isStaliLikeUrl } from "../../utils/stali-urls";
import type { SyncOptions } from "./sync-options";
import { resolveSyncUrls } from "./sync-options";

export const OPENCLAW_CONFIG_PATH =
  process.env.OPENCLAW_CONFIG_PATH?.trim() || path.join(os.homedir(), ".openclaw", "openclaw.json");

export const OPENCLAW_PROVIDER_ID = STALI_PROVIDER_ID;

async function openclawPath(): Promise<string> {
  const info = await resolveToolConfigPath("openclaw");
  return info?.chosen ?? OPENCLAW_CONFIG_PATH;
}

export async function patchOpenClawSettings(
  apiKey: string,
  model = "claude-fable-5",
  syncOptions?: SyncOptions
): Promise<SyncerResult> {
  const urls = resolveSyncUrls(syncOptions);
  const configPath = await openclawPath();
  const key = apiKey.trim();
  const modelId = model.trim() || "claude-fable-5";
  const ref = `${OPENCLAW_PROVIDER_ID}/${modelId}`;

  try {
    const backupPath = await createTimestampBackup(configPath);

    const ok = await patchJsoncFile(configPath, {
      set: [
        { path: ["models", "providers", OPENCLAW_PROVIDER_ID, "baseUrl"], value: urls.openAiBaseUrl },
        { path: ["models", "providers", OPENCLAW_PROVIDER_ID, "apiKey"], value: key },
        { path: ["models", "providers", OPENCLAW_PROVIDER_ID, "api"], value: "openai-completions" },
        {
          path: ["models", "providers", OPENCLAW_PROVIDER_ID, "models"],
          value: [{ id: modelId, name: modelId }],
        },
        { path: ["agents", "defaults", "model", "primary"], value: ref },
      ],
    });
    if (!ok) {
      return {
        toolId: "openclaw",
        toolName: "OpenClaw",
        success: false,
        message: "openclaw.json hỏng định dạng — KHÔNG ghi đè để tránh mất cấu hình",
        configPath,
        backupPath: backupPath || undefined,
        error: `File ${configPath} không parse được. Sửa tay hoặc sao lưu rồi xoá, sau đó chạy lại.`,
      };
    }

    return {
      toolId: "openclaw",
      toolName: "OpenClaw",
      success: true,
      message: `Cấu hình OpenClaw thành công! (${configPath})`,
      configPath,
      backupPath: backupPath || undefined,
    };
  } catch (e: any) {
    return {
      toolId: "openclaw",
      toolName: "OpenClaw",
      success: false,
      message: "Lỗi cấu hình OpenClaw",
      configPath,
      error: e?.message || String(e),
    };
  }
}

export async function resetOpenClawSettings(): Promise<SyncerResult> {
  return restoreToolConfig(await openclawPath());
}
