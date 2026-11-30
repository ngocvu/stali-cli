import path from "path";
import os from "os";
import fs from "fs/promises";
import { SyncerResult } from "../../types";
import { readJsonFileDetailed, writeJsonFile } from "../../utils/file";
import { createTimestampBackup } from "../../utils/backup";
import { CorruptConfigError } from "../../utils/file";
import { resolveToolConfigPath } from "./paths";
import { isStaliLikeUrl } from "../../utils/stali-urls";
import type { SyncOptions } from "./sync-options";
import { resolveSyncUrls } from "./sync-options";

export const GOOSE_PROVIDER_NAME = "custom_stali";

export function gooseProvidersDir(): string {
  if (process.platform === "win32") {
    const appData = process.env.APPDATA?.trim() || path.join(os.homedir(), "AppData", "Roaming");
    return path.join(appData, "Block", "goose", "config", "custom_providers");
  }
  return path.join(os.homedir(), ".config", "goose", "custom_providers");
}

export const GOOSE_CONFIG_PATH = path.join(gooseProvidersDir(), `${GOOSE_PROVIDER_NAME}.json`);

async function goosePath(): Promise<string> {
  const info = await resolveToolConfigPath("goose");
  return info?.chosen ?? GOOSE_CONFIG_PATH;
}

function fail(message: string, configPath: string | undefined, e: any): SyncerResult {
  return {
    toolId: "goose",
    toolName: "Goose",
    success: false,
    message,
    configPath,
    error: e?.message || String(e),
  };
}

export async function patchGooseSettings(
  apiKey: string,
  model = "gpt-5.6-sol",
  syncOptions?: SyncOptions
): Promise<SyncerResult> {
  const urls = resolveSyncUrls(syncOptions);
  const configPath = await goosePath();
  const modelId = model.trim() || "gpt-5.6-sol";
  try {
    const backupPath = await createTimestampBackup(configPath);
    const read = await readJsonFileDetailed<Record<string, any>>(configPath);
    if (read.corrupt) throw new CorruptConfigError(configPath);
    const prior = Array.isArray(read.data?.models) ? read.data!.models : [];
    const kept = prior.filter((m: any) => m && m.name !== modelId);
    await writeJsonFile(configPath, {
      name: GOOSE_PROVIDER_NAME,
      engine: "openai",
      display_name: "Stali API",
      description: "Stali API gateway (OpenAI-compatible)",
      base_url: `${urls.openAiBaseUrl.replace(/\/+$/, "")}/chat/completions`,
      headers: { Authorization: `Bearer ${apiKey.trim()}` },
      models: [{ name: modelId, context_limit: 200000 }, ...kept],
      supports_streaming: true,
      requires_auth: false,
    });
    return {
      toolId: "goose",
      toolName: "Goose",
      success: true,
      message: `Cấu hình Goose thành công! Chạy: goose session --provider ${GOOSE_PROVIDER_NAME} --model ${modelId}`,
      configPath,
      backupPath: backupPath || undefined,
    };
  } catch (e: any) {
    return fail("Lỗi cấu hình Goose", configPath, e);
  }
}

export async function resetGooseSettings(): Promise<SyncerResult> {
  try {
    const configPath = await goosePath();
    const read = await readJsonFileDetailed<Record<string, any>>(configPath);
    if (!read.exists) {
      return {
        toolId: "goose",
        toolName: "Goose",
        success: true,
        message: "Goose chưa có provider Stali — không có gì để reset.",
        configPath,
      };
    }
    if (read.corrupt) throw new CorruptConfigError(configPath);
    if (!isStaliLikeUrl(read.data?.base_url)) {
      return {
        toolId: "goose",
        toolName: "Goose",
        success: true,
        message: "File provider không trỏ Stali — giữ nguyên.",
        configPath,
      };
    }
    const backupPath = await createTimestampBackup(configPath);
    await fs.rm(configPath, { force: true });
    return {
      toolId: "goose",
      toolName: "Goose",
      success: true,
      message: "Đã gỡ provider Stali khỏi Goose!",
      configPath,
      backupPath: backupPath || undefined,
    };
  } catch (e: any) {
    return fail("Lỗi khi reset Goose", undefined, e);
  }
}
