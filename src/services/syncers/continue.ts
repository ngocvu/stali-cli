import path from "path";
import os from "os";
import fs from "fs/promises";
import { parseYAML, stringifyYAML } from "confbox";
import { SyncerResult } from "../../types";
import { writeFileAtomic, restrictFilePermissions } from "../../utils/file";
import { createTimestampBackup } from "../../utils/backup";
import { isStaliLikeUrl } from "../../utils/stali-urls";
import { resolveToolConfigPath } from "./paths";
import type { SyncOptions } from "./sync-options";
import { resolveSyncUrls } from "./sync-options";

export const CONTINUE_CONFIG_PATH = path.join(os.homedir(), ".continue", "config.yaml");
export const CONTINUE_MODEL_NAME = "Stali";

async function continuePath(): Promise<string> {
  const info = await resolveToolConfigPath("continue");
  return info?.chosen ?? CONTINUE_CONFIG_PATH;
}

export function isStaliModelEntry(m: any): boolean {
  return Boolean(m) && typeof m === "object" && (m.name === CONTINUE_MODEL_NAME || isStaliLikeUrl(m.apiBase));
}

export async function readContinueYaml(
  configPath: string
): Promise<{ data: Record<string, any> | null; exists: boolean; corrupt: boolean }> {
  let text: string;
  try {
    text = await fs.readFile(configPath, "utf-8");
  } catch {
    return { data: null, exists: false, corrupt: false };
  }
  if (text.trim() === "") return { data: null, exists: true, corrupt: false };
  try {
    const data = parseYAML(text) as unknown;
    if (!data || typeof data !== "object" || Array.isArray(data)) return { data: null, exists: true, corrupt: true };
    return { data: data as Record<string, any>, exists: true, corrupt: false };
  } catch {
    return { data: null, exists: true, corrupt: true };
  }
}

function corruptResult(configPath: string, backupPath: string | null): SyncerResult {
  return {
    toolId: "continue",
    toolName: "Continue",
    success: false,
    message: "config.yaml hỏng định dạng — KHÔNG ghi đè để tránh mất cấu hình",
    configPath,
    backupPath: backupPath || undefined,
    error: `File ${configPath} không parse được. Sửa tay hoặc sao lưu rồi xoá, sau đó chạy lại.`,
  };
}

async function writeYaml(configPath: string, data: unknown): Promise<void> {
  await writeFileAtomic(configPath, stringifyYAML(data));
  await restrictFilePermissions(configPath);
}

export async function patchContinueSettings(
  apiKey: string,
  model = "claude-fable-5",
  syncOptions?: SyncOptions
): Promise<SyncerResult> {
  const urls = resolveSyncUrls(syncOptions);
  const configPath = await continuePath();
  const modelId = model.trim() || "claude-fable-5";
  try {
    const backupPath = await createTimestampBackup(configPath);
    const read = await readContinueYaml(configPath);
    if (read.corrupt) return corruptResult(configPath, backupPath);
    const data = read.data ?? { name: "Local Config", version: "1.0.0", schema: "v1" };
    const others = (Array.isArray(data.models) ? data.models : []).filter((m: any) => !isStaliModelEntry(m));
    data.models = [
      {
        name: CONTINUE_MODEL_NAME,
        provider: "openai",
        model: modelId,
        apiBase: urls.openAiBaseUrl,
        apiKey: apiKey.trim(),
        roles: ["chat", "edit", "apply"],
      },
      ...others,
    ];
    await writeYaml(configPath, data);
    return {
      toolId: "continue",
      toolName: "Continue",
      success: true,
      message: `Cấu hình Continue thành công! (${configPath}) — nạp lại extension để áp dụng.`,
      configPath,
      backupPath: backupPath || undefined,
    };
  } catch (e: any) {
    return {
      toolId: "continue",
      toolName: "Continue",
      success: false,
      message: "Lỗi cấu hình Continue",
      configPath,
      error: e?.message || String(e),
    };
  }
}

export async function resetContinueSettings(): Promise<SyncerResult> {
  try {
    const configPath = await continuePath();
    const read = await readContinueYaml(configPath);
    if (read.corrupt) return corruptResult(configPath, null);
    const models: any[] = Array.isArray(read.data?.models) ? read.data!.models : [];
    if (!read.data || !models.some(isStaliModelEntry)) {
      return {
        toolId: "continue",
        toolName: "Continue",
        success: true,
        message: "Continue chưa có model Stali — không có gì để reset.",
        configPath,
      };
    }
    const backupPath = await createTimestampBackup(configPath);
    await writeYaml(configPath, { ...read.data, models: models.filter((m) => !isStaliModelEntry(m)) });
    return {
      toolId: "continue",
      toolName: "Continue",
      success: true,
      message: "Đã gỡ model Stali khỏi Continue!",
      configPath,
      backupPath: backupPath || undefined,
    };
  } catch (e: any) {
    return {
      toolId: "continue",
      toolName: "Continue",
      success: false,
      message: "Lỗi khi reset Continue",
      error: e?.message || String(e),
    };
  }
}
