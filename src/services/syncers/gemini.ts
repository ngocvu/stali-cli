import { SyncerResult } from "../../types";
import { buildManualToolGuide } from "../../constants/tools";
import type { SyncOptions } from "./sync-options";
import { resolveSyncUrls } from "./sync-options";

export async function patchGeminiSettings(
  _apiKey: string,
  _model?: string,
  syncOptions?: SyncOptions
): Promise<SyncerResult> {
  const guide = buildManualToolGuide("gemini", resolveSyncUrls(syncOptions).anthropicBaseUrl);
  return {
    toolId: "gemini",
    toolName: "Gemini CLI",
    success: false,
    message: guide.join("\n"),
    error: "MANUAL_ACTION_REQUIRED",
  };
}

export async function resetGeminiSettings(): Promise<SyncerResult> {
  return {
    toolId: "gemini",
    toolName: "Gemini CLI",
    success: true,
    message: "Gemini CLI không có cấu hình do stali-cli quản lý — không có gì để khôi phục.",
  };
}
