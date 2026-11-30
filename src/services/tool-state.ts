import { MANUAL_TOOL_IDS } from "../constants/tools";
import { readJsonFileDetailed, readTomlFileDetailed } from "../utils/file";
import type { StaliResolvedUrls } from "../utils/stali-urls";
import { getToolSyncStatus } from "./syncers";
import { resolveToolConfigPath } from "./syncers/paths";

const ENV_KEY_TOOL_IDS = new Set(["zed"]);

export type ToolState = "connected" | "pending" | "broken" | "manual" | "absent";

export const TOOL_STATE_LABELS: Record<ToolState, string> = {
  connected: "đã nối Stali",
  pending: "chưa nối",
  broken: "cấu hình hỏng",
  manual: "cần thao tác tay",
  absent: "không phát hiện",
};

export interface ToolStateResult {
  state: ToolState;
  detail?: string;
}

export interface ToolStateCarrier {
  installed: boolean;
  toolId: string;
  configuredForStali: boolean;
  state?: ToolState;
}

export function toolStateOf(entry: ToolStateCarrier): ToolState {
  if (entry.state) return entry.state;
  if (!entry.installed) return "absent";
  if (MANUAL_TOOL_IDS.has(entry.toolId)) return "manual";
  return entry.configuredForStali ? "connected" : "pending";
}

async function isCorruptFile(filePath: string): Promise<boolean> {
  if (/\.ya?ml$/.test(filePath)) return false;
  const read = filePath.endsWith(".toml")
    ? await readTomlFileDetailed(filePath)
    : await readJsonFileDetailed(filePath);
  return read.corrupt;
}

export async function classifyTool(
  toolId: string,
  installed: boolean,
  urls?: StaliResolvedUrls
): Promise<ToolStateResult> {
  if (!installed) return { state: "absent" };
  if (MANUAL_TOOL_IDS.has(toolId)) return { state: "manual" };

  const resolved = await resolveToolConfigPath(toolId);
  if (resolved?.exists && (await isCorruptFile(resolved.chosen))) {
    return { state: "broken", detail: "sai định dạng, cần sửa tay" };
  }

  const status = await getToolSyncStatus(toolId, urls ? { urls } : undefined);
  if (status?.configured) {
    if (status.apiKeyPresent) return { state: "connected" };
    if (ENV_KEY_TOOL_IDS.has(toolId)) {
      return { state: "manual", detail: "đã ghi cấu hình, cần đặt STALI_API_KEY" };
    }
    return { state: "broken", detail: "thiếu API key" };
  }
  return { state: "pending" };
}
