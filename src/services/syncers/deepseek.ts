import path from "path";
import os from "os";
import fs from "fs/promises";
import { SyncerResult } from "../../types";
import { restoreToolConfig } from "./common";
import { readTomlFileDetailed, writeTomlFile } from "../../utils/file";
import { createTimestampBackup } from "../../utils/backup";
import { resolveToolConfigPath } from "./paths";
import type { SyncOptions } from "./sync-options";
import { resolveSyncUrls } from "./sync-options";

export const DEEPSEEK_CONFIG_PATH = path.join(os.homedir(), ".deepseek", "config.toml");

async function deepseekPath(): Promise<string> {
  const info = await resolveToolConfigPath("deepseek-tui");
  return info?.chosen ?? DEEPSEEK_CONFIG_PATH;
}

export async function patchDeepSeekSettings(
  apiKey: string,
  model = "deepseek-v4-flash",
  syncOptions?: SyncOptions
): Promise<SyncerResult> {
  const urls = resolveSyncUrls(syncOptions);
  const configPath = await deepseekPath();

  try {
    const backupPath = await createTimestampBackup(configPath);

    const tomlRead = await readTomlFileDetailed<Record<string, any>>(configPath);
    if (tomlRead.corrupt) {
      return {
        toolId: "deepseek-tui",
        toolName: "DeepSeek TUI",
        success: false,
        message: "config.toml hỏng định dạng — KHÔNG ghi đè để tránh mất cấu hình",
        configPath,
        backupPath: backupPath || undefined,
        error: `File ${configPath} không parse được. Sửa tay hoặc sao lưu rồi xoá, sau đó chạy lại.`,
      };
    }
    const parsed = tomlRead.data || {};
    parsed.provider = "openai";
    parsed.default_text_model = model;
    parsed.providers = {
      ...(parsed.providers || {}),
      openai: {
        ...(parsed.providers?.openai || {}),
        api_key: apiKey.trim(),
        base_url: urls.openAiBaseUrl,
      },
    };
    await writeTomlFile(configPath, parsed);

    return {
      toolId: "deepseek-tui",
      toolName: "DeepSeek TUI",
      success: true,
      message: `Cấu hình DeepSeek TUI thành công! (${configPath})`,
      configPath,
      backupPath: backupPath || undefined,
    };
  } catch (e: any) {
    return {
      toolId: "deepseek-tui",
      toolName: "DeepSeek TUI",
      success: false,
      message: "Lỗi cấu hình DeepSeek TUI",
      configPath,
      error: e?.message || String(e),
    };
  }
}

export async function resetDeepSeekSettings(): Promise<SyncerResult> {
  return restoreToolConfig(await deepseekPath());
}

export async function deepseekConfigExists(): Promise<boolean> {
  try {
    await fs.access(await deepseekPath());
    return true;
  } catch {
    return false;
  }
}
