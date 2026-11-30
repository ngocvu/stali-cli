import { SUPPORTED_TOOLS } from "../constants/tools";
import { summarizeGatewayPending } from "./gateway-summary";
import type { ToolDiscoveryEntry } from "./tool-discovery";

export type ScanCommand = "scan" | "gateway-scan";

export interface GatewayPlanJsonInput {
  summary: {
    totalTools: number;
    installed: number;
    configured: number;
    pending: number;
    broken?: number;
    manual?: number;
  };
  targets: string[];
  skipped: Array<{ toolId: string; toolName: string; reason: string }>;
  tools: ToolDiscoveryEntry[];
}

export function formatGatewayScanJson(
  tools: ToolDiscoveryEntry[],
  command: ScanCommand = "scan"
): Record<string, unknown> {
  const summary = summarizeGatewayPending(tools);
  return {
    command,
    schemaVersion: 2,
    summary: {
      totalTools: SUPPORTED_TOOLS.length,
      installed: summary.installed,
      configured: summary.configured,
      pending: summary.pending,
      broken: summary.broken,
      manual: summary.manual,
    },
    pendingGateway: summary.pendingGateway,
    pendingGatewayCount: summary.pendingGatewayCount,
    manualTools: summary.manualTools,
    tools,
  };
}

export function formatGatewayPlanJson(plan: GatewayPlanJsonInput): Record<string, unknown> {
  const pending = summarizeGatewayPending(plan.tools);
  return {
    command: "gateway-plan",
    schemaVersion: 2,
    pendingGateway: pending.pendingGateway,
    pendingGatewayCount: pending.pendingGatewayCount,
    summary: plan.summary,
    targets: plan.targets,
    skipped: plan.skipped,
    tools: plan.tools,
  };
}
