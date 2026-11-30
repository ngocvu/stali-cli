import { toolStateOf } from "./tool-state";
import type { ToolDiscoveryEntry } from "./tool-discovery";

export interface GatewayPendingSummary {
  installed: number;
  configured: number;
  pending: number;
  broken: number;
  manual: number;
  pendingGateway: string[];
  pendingGatewayCount: number;
  manualTools: string[];
}

export function summarizeGatewayPending(
  entries: ToolDiscoveryEntry[]
): GatewayPendingSummary {
  const states = entries.map((e) => ({ id: e.toolId, state: toolStateOf(e) }));
  const ids = (...wanted: string[]) =>
    states.filter((s) => wanted.includes(s.state)).map((s) => s.id);
  const pendingGateway = ids("pending", "broken");
  const manualTools = ids("manual");
  const configured = ids("connected").length;
  return {
    installed: configured + pendingGateway.length + manualTools.length,
    configured,
    pending: pendingGateway.length,
    broken: ids("broken").length,
    manual: manualTools.length,
    pendingGateway,
    pendingGatewayCount: pendingGateway.length,
    manualTools,
  };
}
