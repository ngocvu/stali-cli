import { execFile } from "child_process";
import fs from "fs/promises";
import { VERSION } from "../version";
import {
  getStaliBinDir,
  getStaliCliInstallDir,
  getStaliConfigPath,
  getStaliHome,
} from "../constants/paths";
import { authStatus } from "./auth-cli";
import { runPluginsDoctor } from "./plugin-doctor";
import { detectInstallMode, type InstallMode } from "./install-mode";
import {
  discoverInstalledTools,
  formatDiscoverySignal,
  type ToolDiscoveryEntry,
} from "./tool-discovery";
import { fetchNpmLatestVersion, type VersionCheckResult } from "./version-check";

export interface CliGatewaySummary {
  installed: number;
  configured: number;
  pending: number;
  pendingGateway: string[];
  pendingGatewayCount: number;
  tools: Array<{
    id: string;
    name: string;
    signals: string;
    configured: boolean;
  }>;
}

export interface CliInfoSnapshot {
  version: string;
  platform: string;
  nodeVersion: string;
  bunVersion?: string;
  installMode: InstallMode;
  installDetail?: string;
  installVersion?: string;
  staliHome: string;
  cliInstallDir: string;
  binDir: string;
  configPath: string;
  configExists: boolean;
  auth: {
    hasKey: boolean;
    valid?: boolean;
    masked?: string;
  };
  doctor: {
    configured: number;
    total: number;
  };
  plugins: {
    configured: number;
    total: number;
  };
  npm?: VersionCheckResult;
  gateway: CliGatewaySummary;

  pendingGateway: string[];
  pendingGatewayCount: number;
  schemaVersion: 2;
  telemetry?: {
    enabled: boolean;
    queueDepth: number;
  };

  setup?: {
    ready: boolean;
    authOk: boolean;
    gatewayPending: number;
    nextCommand: string;
  };

  offline?: boolean;
}

export interface GatherCliInfoOptions {

  offline?: boolean;

  validateAuth?: boolean;

  checkNpm?: boolean;

  skipPluginScan?: boolean;

  skipBunVersion?: boolean;
}

async function summarizePluginsFast(): Promise<{ configured: number; total: number }> {
  const { loadPlugins } = await import("./plugins");
  const plugins = await loadPlugins();
  return { configured: 0, total: plugins.length };
}

function summarizeGateway(entries: ToolDiscoveryEntry[]): CliGatewaySummary {
  const installedEntries = entries.filter((e) => e.installed);
  const configured = installedEntries.filter((e) => e.configuredForStali).length;
  const pendingGateway = installedEntries
    .filter((e) => !e.configuredForStali)
    .map((e) => e.toolId);
  return {
    installed: installedEntries.length,
    configured,
    pending: installedEntries.length - configured,
    pendingGateway,
    pendingGatewayCount: pendingGateway.length,
    tools: installedEntries.map((e) => ({
      id: e.toolId,
      name: e.toolName,
      signals: formatDiscoverySignal(e.signals),
      configured: e.configuredForStali,
    })),
  };
}

function detectBunVersion(): Promise<string | undefined> {
  const bun = process.env.BUN_BIN || "bun";
  return new Promise((resolve) => {
    execFile(bun, ["--version"], { encoding: "utf8", timeout: 5000 }, (err, stdout) => {
      resolve(err ? undefined : stdout.trim() || undefined);
    });
  });
}

const NPM_CHECK_TIMEOUT_MS = 1500;

async function fetchNpmQuick(): Promise<VersionCheckResult | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), NPM_CHECK_TIMEOUT_MS);
  });
  try {
    return await Promise.race([fetchNpmLatestVersion().catch(() => undefined), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function gatherCliInfo(options?: GatherCliInfoOptions): Promise<CliInfoSnapshot> {
  const offline = options?.offline ?? false;
  const validateAuth = options?.validateAuth ?? !offline;
  const checkNpm = options?.checkNpm ?? false;
  const skipPluginScan = options?.skipPluginScan ?? offline;
  const skipBun = options?.skipBunVersion ?? offline;

  const configPath = getStaliConfigPath();
  const configExists = await fs
    .access(configPath)
    .then(() => true)
    .catch(() => false);

  const authPromise = validateAuth
    ? authStatus()
    : authStatus({ localOnly: true });

  const pluginPromise = skipPluginScan
    ? summarizePluginsFast()
    : runPluginsDoctor().then((r) => ({
        configured: r.plugins.filter((p) => p.configuredForStali).length,
        total: r.plugins.length,
      }));

  const npmPromise = checkNpm
    ? fetchNpmQuick()
    : Promise.resolve(undefined as VersionCheckResult | undefined);

  const [auth, pluginSummary, installInfo, gatewayEntries, npm, telemetryCfg, telemetryQueue, bunVersion] =
    await Promise.all([
    authPromise,
    pluginPromise,
    detectInstallMode(),
    discoverInstalledTools(),
    npmPromise,
    import("./telemetry").then((m) => m.readTelemetryConfig()),
    import("./telemetry").then((m) => m.readTelemetryQueueDepth()),
    skipBun ? Promise.resolve(undefined) : detectBunVersion(),
  ]);
  const configured = gatewayEntries.filter((e) => e.configuredForStali).length;
  const gatewaySummary = summarizeGateway(gatewayEntries);
  const authOk = Boolean(auth.hasKey && (auth.valid ?? offline));
  const setupReady = authOk && gatewaySummary.pending === 0;
  const nextCommand = !auth.hasKey
    ? "stali setup -k sk-stali-..."
    : gatewaySummary.pending > 0
      ? "stali gw"
      : "stali doctor";

  return {
    version: VERSION,
    platform: `${process.platform} ${process.arch}`,
    nodeVersion: process.version,
    bunVersion,
    installMode: installInfo.mode,
    installDetail: installInfo.detail,
    installVersion: installInfo.version,
    staliHome: getStaliHome(),
    cliInstallDir: getStaliCliInstallDir(),
    binDir: getStaliBinDir(),
    configPath,
    configExists,
    auth: {
      hasKey: auth.hasKey,
      valid: auth.valid,
      masked: auth.masked,
    },
    doctor: {
      configured,
      total: gatewayEntries.length,
    },
    plugins: {
      configured: pluginSummary.configured,
      total: pluginSummary.total,
    },
    npm: npm ?? undefined,
    gateway: gatewaySummary,
    pendingGateway: gatewaySummary.pendingGateway,
    pendingGatewayCount: gatewaySummary.pendingGatewayCount,
    schemaVersion: 2,
    setup: {
      ready: setupReady,
      authOk,
      gatewayPending: gatewaySummary.pending,
      nextCommand,
    },
    telemetry: {
      enabled: telemetryCfg.enabled,
      queueDepth: telemetryQueue,
    },
    offline: offline || (!validateAuth && !checkNpm),
  };
}
