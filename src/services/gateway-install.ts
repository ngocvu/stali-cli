import chalk from "chalk";
import os from "os";
import { loadStaliConfig } from "./config";
import type { ValidateResult } from "./api";
import { runConfigureBatch, type ConfigureBatchItem } from "./configure-batch";
import {
  discoverInstalledTools,
  type DiscoveryScanContext,
  formatDiscoverySignal,
  type ToolDiscoveryEntry,
} from "./tool-discovery";
import { TOOL_STATE_LABELS, toolStateOf, type ToolState } from "./tool-state";
import { MANUAL_TOOL_IDS, SUPPORTED_TOOLS, buildManualToolGuide } from "../constants/tools";
import { resolveStaliUrls } from "../utils/stali-urls";
import { getToolById, resolveToolId } from "../utils/tool-utils";
import { summarizeGatewayPending } from "./gateway-summary";
import { formatGatewayPlanJson, formatGatewayScanJson, type ScanCommand } from "./scan-json";

export interface GatewayScanOptions {
  json?: boolean;

  command?: ScanCommand;
}

export interface GatewayInstallOptions {
  apiKey: string;
  model?: string;
  baseUrl?: string;
  dryRun?: boolean;

  yes?: boolean;

  all?: boolean;

  force?: boolean;
  only?: string[];
  skip?: string[];
  continueOnError?: boolean;
  includePlugins?: boolean;

  discovery?: ToolDiscoveryEntry[];

  prefetchedValidation?: ValidateResult;

  ctx?: DiscoveryScanContext;
}

export interface GatewayPlanOptions {
  all?: boolean;
  force?: boolean;
  only?: string[];
  skip?: string[];
}

export interface GatewayPlan {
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
  unknown?: string[];
  tools: ToolDiscoveryEntry[];
}

function resolveToolIdList(inputs?: string[]): { ids: Set<string> | null; unknown: string[] } {
  if (!inputs || inputs.length === 0) return { ids: null, unknown: [] };
  const ids = new Set<string>();
  const unknown: string[] = [];
  for (const input of inputs) {
    const id = resolveToolId(input);
    if (getToolById(id)) ids.add(id);
    else unknown.push(input);
  }
  return { ids, unknown };
}

export function resolveGatewayTargets(
  discovery: ToolDiscoveryEntry[],
  opts: GatewayPlanOptions
): { targets: string[]; skipped: GatewayPlan["skipped"]; unknown: string[] } {
  const only = resolveToolIdList(opts.only);
  const skip = resolveToolIdList(opts.skip);
  const skipped: GatewayPlan["skipped"] = [];
  const targets: string[] = [];

  for (const e of discovery) {
    const state = toolStateOf(e);
    const note = (reason: string) => skipped.push({ toolId: e.toolId, toolName: e.toolName, reason });

    if (only.ids && !only.ids.has(e.toolId)) {
      note("not_selected");
    } else if (skip.ids?.has(e.toolId)) {
      note("skipped");
    } else if (MANUAL_TOOL_IDS.has(e.toolId)) {
      if (state !== "absent") note("manual");
    } else if (!e.installed && !opts.all && !only.ids) {
      note("not_installed");
    } else if ((state === "connected" || state === "manual") && !opts.force) {
      note("already_configured");
    } else {
      targets.push(e.toolId);
    }
  }

  return { targets, skipped, unknown: [...only.unknown, ...skip.unknown] };
}

export async function planGatewayInstall(
  opts?: GatewayPlanOptions & { discovery?: ToolDiscoveryEntry[] }
): Promise<GatewayPlan> {
  const discovery = opts?.discovery ?? (await discoverInstalledTools());
  return buildGatewayPlan(discovery, opts);
}

export function buildGatewayPlan(
  discovery: ToolDiscoveryEntry[],
  opts?: GatewayPlanOptions
): GatewayPlan {
  const summary = summarizeGatewayPending(discovery);
  const { targets, skipped, unknown } = resolveGatewayTargets(discovery, opts ?? {});

  return {
    summary: {
      totalTools: SUPPORTED_TOOLS.length,
      installed: summary.installed,
      configured: summary.configured,
      pending: summary.pending,
      broken: summary.broken,
      manual: summary.manual,
    },
    targets,
    skipped,
    unknown,
    tools: discovery,
  };
}

const STATE_ICON: Record<ToolState, string> = {
  connected: "✓",
  pending: "○",
  broken: "✗",
  manual: "!",
  absent: "·",
};

function paintState(state: ToolState, text: string): string {
  switch (state) {
    case "connected":
      return chalk.green(text);
    case "pending":
      return chalk.yellow(text);
    case "broken":
      return chalk.red(text);
    case "manual":
      return chalk.cyan(text);
    default:
      return chalk.gray(text);
  }
}

function shortenHome(p: string): string {
  const home = os.homedir();
  return p.startsWith(home) ? `~${p.slice(home.length)}` : p;
}

function pad(text: string, width: number): string {
  return text + " ".repeat(Math.max(0, width - text.length));
}

function describeState(e: ToolDiscoveryEntry): string {
  const state = toolStateOf(e);
  return TOOL_STATE_LABELS[state] + (e.stateDetail ? ` — ${e.stateDetail}` : "");
}

export function renderScanTable(entries: ToolDiscoveryEntry[]): string[] {
  const found = entries.filter((e) => toolStateOf(e) !== "absent");
  const absent = entries.filter((e) => toolStateOf(e) === "absent");
  const nameW = Math.max(8, ...found.map((e) => e.toolName.length));
  const stateW = Math.max(8, ...found.map((e) => describeState(e).length));
  const sigW = Math.max(6, ...found.map((e) => formatDiscoverySignal(e.signals).length));
  const lines: string[] = [];
  if (found.length > 0) {
    lines.push(
      chalk.gray(`  ${pad("Ứng dụng", nameW)}  ${pad("Trạng thái", stateW)}  ${pad("Phát hiện", sigW)}  Cấu hình`)
    );
  }
  for (const e of found) {
    const state = toolStateOf(e);
    const cells =
      `${STATE_ICON[state]} ${pad(e.toolName, nameW)}  ${pad(describeState(e), stateW)}  ` +
      `${pad(formatDiscoverySignal(e.signals), sigW)}  ${state === "manual" ? "—" : shortenHome(e.configPath)}`;
    lines.push(paintState(state, cells));
  }
  if (absent.length > 0) {
    lines.push(chalk.gray(`· Không thấy: ${absent.map((e) => e.toolName).join(", ")}`));
  }
  return lines;
}

function printManualGuides(entries: ToolDiscoveryEntry[], baseUrl?: string): void {
  const anthropicBaseUrl = resolveStaliUrls(baseUrl).anthropicBaseUrl;
  for (const e of entries.filter((x) => toolStateOf(x) === "manual")) {
    console.log(chalk.cyan(`\n${e.toolName} — cần thao tác tay:`));
    for (const line of buildManualToolGuide(e.toolId, anthropicBaseUrl)) console.log(chalk.gray(`  ${line}`));
  }
}

function formatCounts(entries: ToolDiscoveryEntry[]): string {
  const s = summarizeGatewayPending(entries);
  const parts = [
    `${chalk.white(String(s.installed))}/${SUPPORTED_TOOLS.length} đang dùng`,
    `${chalk.green(String(s.configured))} đã nối`,
    `${chalk.yellow(String(s.pending - s.broken))} chưa nối`,
  ];
  if (s.broken > 0) parts.push(`${chalk.red(String(s.broken))} hỏng`);
  if (s.manual > 0) parts.push(`${chalk.cyan(String(s.manual))} cần tay`);
  return parts.join(" · ");
}

export async function runGatewayScan(opts?: GatewayScanOptions): Promise<ToolDiscoveryEntry[]> {
  const entries = await discoverInstalledTools();
  if (opts?.json) {
    console.log(
      JSON.stringify(formatGatewayScanJson(entries, opts.command ?? "scan"), null, 2)
    );
    return entries;
  }

  const summary = summarizeGatewayPending(entries);
  console.log(chalk.bold.cyan("\n🌐 STALI — QUÉT ỨNG DỤNG AI\n"));
  console.log(`${formatCounts(entries)}\n`);
  for (const line of renderScanTable(entries)) console.log(`  ${line}`);
  printManualGuides(entries);

  if (summary.pending > 0) {
    console.log(chalk.cyan("\n💡 Nối tất cả: stali setup -k sk-stali-...   (thêm --dry-run để xem trước)\n"));
  } else if (summary.installed > 0) {
    console.log(chalk.green("\n✅ Mọi app đang dùng đã nối Stali.\n"));
  } else {
    console.log(chalk.yellow("\n⚠️  Không phát hiện app AI nào. Cài một app rồi chạy lại: stali scan\n"));
  }

  return entries;
}

export async function runGatewayPlan(opts?: {
  json?: boolean;
  all?: boolean;
  force?: boolean;
  only?: string[];
  skip?: string[];
}): Promise<GatewayPlan> {
  const plan = await planGatewayInstall({
    all: opts?.all,
    force: opts?.force,
    only: opts?.only,
    skip: opts?.skip,
  });

  if (opts?.json) {
    console.log(JSON.stringify(formatGatewayPlanJson(plan), null, 2));
    return plan;
  }

  console.log(chalk.bold.cyan("\n📋 STALI — KẾ HOẠCH NỐI\n"));
  console.log(`${formatCounts(plan.tools)}\n`);

  if (plan.targets.length > 0) {
    console.log(chalk.white("Sẽ nối:"));
    for (const id of plan.targets) {
      const e = plan.tools.find((t) => t.toolId === id);
      console.log(`  • ${e?.toolName || id} ${chalk.gray(`(${e ? TOOL_STATE_LABELS[toolStateOf(e)] : ""})`)}`);
    }
    console.log(chalk.cyan(`\nChạy: stali setup -k sk-stali-...\n`));
  } else {
    console.log(chalk.green("✅ Không có app cần nối.\n"));
  }

  return plan;
}

export interface GatewayAutoOptions extends GatewayInstallOptions {
  json?: boolean;
  silent?: boolean;
}

export interface GatewayVerifyItem {
  toolId: string;
  toolName: string;
  before: ToolState;
  after: ToolState;
  ok: boolean;
}

export interface GatewayAutoResult {
  plan: GatewayPlan;
  install?: { items: ConfigureBatchItem[]; allOk: boolean; targets: string[] };
  verify?: GatewayVerifyItem[];
  after?: ToolDiscoveryEntry[];
}

function printUnknown(unknown: string[] | undefined): void {
  if (unknown && unknown.length > 0) {
    console.error(chalk.yellow(`⚠️  Bỏ qua tên tool không hợp lệ: ${unknown.join(", ")}`));
  }
}

export async function runGatewayAuto(opts: GatewayAutoOptions): Promise<GatewayAutoResult> {
  const planOpts = { all: opts.all, force: opts.force, only: opts.only, skip: opts.skip };
  const ctx = opts.ctx;
  const discovery = opts.discovery ?? (await discoverInstalledTools({ ctx }));
  const plan = buildGatewayPlan(discovery, planOpts);
  const baseUrl = opts.baseUrl ?? (await loadStaliConfig())?.baseUrl;
  const quiet = Boolean(opts.json || opts.silent);

  if (!quiet) {
    console.log(chalk.bold.cyan("\n⚡ STALI — TỰ ĐỘNG NỐI ỨNG DỤNG AI\n"));
    printUnknown(plan.unknown);
    if (!opts.yes) {
      console.log(`${formatCounts(plan.tools)}\n`);
      for (const line of renderScanTable(plan.tools)) console.log(`  ${line}`);
      console.log("");
    }
  }

  if (plan.targets.length === 0) {
    if (opts.json) {
      console.log(
        JSON.stringify(
          { ok: true, dryRun: Boolean(opts.dryRun), plan, install: null, verify: [], reason: "no_targets" },
          null,
          2
        )
      );
    } else if (!quiet) {
      console.log(chalk.green("✅ Không có app cần nối (đã đúng hoặc chưa phát hiện).\n"));
      printManualGuides(plan.tools, baseUrl);
    }
    return { plan };
  }

  const hasKey = Boolean(opts.apiKey?.trim());
  if (!hasKey && !opts.dryRun) {
    if (opts.json) {
      console.log(
        JSON.stringify(
          { ok: false, error: "missing_api_key", dryRun: Boolean(opts.dryRun), plan, targets: plan.targets },
          null,
          2
        )
      );
    } else if (!quiet) {
      console.error(chalk.red("❌ Thiếu API key. Chạy: stali setup -k sk-stali-..."));
    }
    throw new Error("missing_api_key");
  }

  const install =
    opts.dryRun && !hasKey
      ? { items: [] as ConfigureBatchItem[], allOk: true, targets: plan.targets }
      : await runGatewayInstall({ ...opts, baseUrl, discovery });

  let verify: GatewayVerifyItem[] | undefined;
  let after: ToolDiscoveryEntry[] | undefined;
  if (!opts.dryRun) {
    after = await discoverInstalledTools({ ctx });
    verify = plan.targets.map((id) => {
      const before = toolStateOf(discovery.find((d) => d.toolId === id)!);
      const entry = after!.find((d) => d.toolId === id);
      const afterState = entry ? toolStateOf(entry) : "absent";
      return {
        toolId: id,
        toolName: entry?.toolName ?? id,
        before,
        after: afterState,
        ok: afterState === "connected" || afterState === "manual",
      };
    });
  }

  const allOk = install.allOk && (verify ? verify.every((v) => v.ok) : true);

  if (opts.json) {
    console.log(
      JSON.stringify(
        {
          ok: allOk,
          dryRun: Boolean(opts.dryRun),
          plan,
          install: { targets: install.targets, items: install.items },
          verify: verify ?? [],
          tools: after ?? plan.tools,
        },
        null,
        2
      )
    );
    return { plan, install: { ...install, allOk }, verify, after };
  }

  if (quiet) return { plan, install: { ...install, allOk }, verify, after };

  if (opts.dryRun) {
    console.log(chalk.cyan("🔍 Dry-run — không ghi file nào. Sẽ nối:"));
    for (const id of install.targets) {
      const e = discovery.find((d) => d.toolId === id);
      console.log(`  • ${e?.toolName || id} ${chalk.gray(`← ${e ? TOOL_STATE_LABELS[toolStateOf(e)] : ""}`)}`);
    }
    console.log("");
    return { plan, install, verify, after };
  }

  for (const item of install.items) {
    const v = verify?.find((x) => x.toolId === item.toolId);
    const ok = v ? v.ok : item.success;
    const icon = ok ? chalk.green("✓") : chalk.red("✗");
    const change = v ? chalk.gray(` (${TOOL_STATE_LABELS[v.before]} → ${TOOL_STATE_LABELS[v.after]})`) : "";
    console.log(`${icon} ${chalk.white(item.toolName || item.toolId)}${change}${ok ? "" : ` — ${item.message}`}`);
  }
  const okCount = verify?.filter((v) => v.ok).length ?? 0;
  console.log(
    allOk
      ? chalk.green(`\n✅ Đã nối ${okCount}/${verify?.length ?? 0} app và xác minh lại thành công.\n`)
      : chalk.yellow(`\n⚠️  Nối được ${okCount}/${verify?.length ?? 0} app — xem dòng ✗ ở trên rồi chạy lại: stali setup\n`)
  );
  printManualGuides(after ?? plan.tools, baseUrl);
  return { plan, install: { ...install, allOk }, verify, after };
}

export async function runGatewayInstall(
  opts: GatewayInstallOptions
): Promise<{ items: ConfigureBatchItem[]; allOk: boolean; targets: string[] }> {
  const discovery = opts.discovery ?? (await discoverInstalledTools());
  const { targets } = resolveGatewayTargets(discovery, opts);

  if (targets.length === 0) {
    const msg = opts.all
      ? "Không có tool để cấu hình"
      : "Không có app cần cài gateway (đã OK hoặc chưa phát hiện app nào)";
    return {
      items: [{ toolId: "", toolName: "", success: true, message: msg }],
      allOk: true,
      targets: [],
    };
  }

  const cfg = await loadStaliConfig();
  const batch = await runConfigureBatch({
    apiKey: opts.apiKey,
    model: opts.model,
    baseUrl: opts.baseUrl ?? cfg?.baseUrl,
    toolInputs: targets,
    dryRun: opts.dryRun,
    continueOnError: opts.continueOnError ?? true,
    skipAdvanced: false,
    includePlugins: opts.includePlugins,
    prefetchedValidation: opts.prefetchedValidation,
    parallel: true,
  });

  return { ...batch, targets };
}
