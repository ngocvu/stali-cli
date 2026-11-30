import { SyncerResult } from "../../types";
import { buildManualToolGuide } from "../../constants/tools";
import type { SyncOptions } from "./sync-options";
import { resolveSyncUrls } from "./sync-options";

export async function patchCoworkSettings(
  _apiKey: string,
  _model?: string,
  syncOptions?: SyncOptions
): Promise<SyncerResult> {
  const guide = buildManualToolGuide("cowork", resolveSyncUrls(syncOptions).anthropicBaseUrl);
  return {
    toolId: "cowork",
    toolName: "Cowork",
    success: false,
    message: guide.join("\n"),
    error: "MANUAL_ACTION_REQUIRED",
  };
}

export async function resetCoworkSettings(): Promise<SyncerResult> {
  return {
    toolId: "cowork",
    toolName: "Cowork",
    success: true,
    message: "Cowork không có file cấu hình do CLI quản lý — không có gì để khôi phục.",
  };
}
