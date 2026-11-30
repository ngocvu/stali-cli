import { validateApiKeyAndFetchModels, type ValidateResult } from "./api";
import { runHealthCheck } from "./health-check";
import { loadStaliConfig, saveStaliConfig } from "./config";
import { resolveIncludePluginsFromHome } from "../utils/include-plugins";
import { buildDiscoveryScanContext, discoverInstalledTools, type ToolDiscoveryEntry } from "./tool-discovery";
import { summarizeGatewayPending } from "./gateway-summary";
import { verifyConfiguration } from "./verify-cli";
import { validateTokenFormat } from "../utils/token";

export interface InitOptions {
  apiKey: string;
  skipConfigure?: boolean;
  baseUrl?: string;
  includePlugins?: boolean;
  noPlugins?: boolean;
  skipCompletion?: boolean;
  skipCliCheck?: boolean;
  upgradeCli?: boolean;

  installedOnly?: boolean;

  yes?: boolean;
  dryRun?: boolean;
  silent?: boolean;
  force?: boolean;
  only?: string[];
  skip?: string[];
}

export interface InitResult {
  success: boolean;
  steps: { name: string; ok: boolean; detail?: string }[];
  durationMs?: number;
  gateway?: {
    installed: number;
    configured: number;
    pending: number;
    pendingGateway: string[];
    pendingGatewayCount: number;
  };
}

export function evaluateInitSuccess(
  steps: InitResult["steps"],
  opts: { skipConfigure?: boolean }
): boolean {
  const login = steps.find((s) => s.name === "auth login");
  const gateway = steps.find((s) => s.name === "gateway auto");
  const check = steps.find((s) => s.name === "check");
  const gatewayOk = opts.skipConfigure ? true : (gateway?.ok ?? false);
  return Boolean(login?.ok && gatewayOk && check?.ok);
}

function formatHealthDetail(health: Awaited<ReturnType<typeof runHealthCheck>>): string {
  const tools = `${health.doctorConfigured}/${health.doctorTotal} tools`;
  if (health.pluginsTotal > 0) {
    return `${tools}, ${health.pluginsConfigured}/${health.pluginsTotal} plugins`;
  }
  return tools;
}

export async function runInit(opts: InitOptions): Promise<InitResult> {
  const t0 = performance.now();
  const steps: InitResult["steps"] = [];
  const config = await loadStaliConfig();
  const baseUrl = opts.baseUrl ?? config?.baseUrl;
  const trimmedKey = opts.apiKey.trim();

  const ctxPromise = buildDiscoveryScanContext();
  const discoveryPromise: Promise<ToolDiscoveryEntry[] | null> = opts.skipConfigure
    ? Promise.resolve(null)
    : ctxPromise.then((ctx) => discoverInstalledTools({ ctx }));

  const login = await (async () => {
    if (!trimmedKey) {
      return {
        success: false as const,
        message: "API key trống",
        preDiscovery: null as ToolDiscoveryEntry[] | null,
        validation: null as ValidateResult | null,
      };
    }
    const [validation, preDiscovery] = await Promise.all([
      opts.dryRun
        ? Promise.resolve<ValidateResult>({
            valid: !validateTokenFormat(trimmedKey),
            error: validateTokenFormat(trimmedKey) ?? undefined,
            models: [],
            defaultModel: "",
          })
        : validateApiKeyAndFetchModels(trimmedKey, { baseUrl }),
      discoveryPromise,
    ]);
    if (!validation.valid) {
      return {
        success: false as const,
        message: validation.error || "Token không hợp lệ",
        preDiscovery,
        validation: null,
      };
    }
    if (!opts.dryRun) {
      await saveStaliConfig({
        apiKey: trimmedKey,
        currentModel: validation.defaultModel,
        ...(baseUrl ? { baseUrl } : {}),
      });
    }
    return {
      success: true as const,
      message: opts.dryRun ? "Dry-run: key hợp lệ về định dạng, chưa lưu" : "Đã lưu API key vào ~/.stali/config.json",
      preDiscovery,
      validation,
    };
  })();

  steps.push({
    name: "auth login",
    ok: login.success,
    detail: login.message,
  });
  if (!login.success) {
    return { success: false, steps, durationMs: Math.round(performance.now() - t0) };
  }

  const preDiscovery = "preDiscovery" in login ? login.preDiscovery : null;
  const keyValidation = "validation" in login ? login.validation : null;

  if (!opts.skipCliCheck) {
    try {
      const { fetchNpmLatestVersion } = await import("./version-check");
      const ver = await fetchNpmLatestVersion();
      if (opts.upgradeCli && ver.updateAvailable) {
        const { runInstallCli } = await import("./install-cli");
        const code = await runInstallCli({ npm: true });
        steps.push({
          name: "cli upgrade",
          ok: code === 0,
          detail: code === 0 ? `→ ${ver.latest}` : "npm install thất bại",
        });
      } else {
        steps.push({
          name: "cli version",
          ok: true,
          detail: ver.updateAvailable
            ? `có bản mới ${ver.latest} — stali install --npm`
            : `${ver.current} (latest)`,
        });
      }
    } catch (e: unknown) {
      steps.push({
        name: "cli version",
        ok: true,
        detail: e instanceof Error ? e.message : "skip (offline)",
      });
    }
  }

  const ctx = await ctxPromise;
  let postInstallDiscovery: ToolDiscoveryEntry[] | undefined;

  if (!opts.skipConfigure) {
    const includePlugins = await resolveIncludePluginsFromHome({
      includePlugins: opts.includePlugins,
      noPlugins: opts.noPlugins,
    });
    const useInstalledOnly = opts.installedOnly !== false;
    const { runGatewayAuto } = await import("./gateway-install");
    const batch = await runGatewayAuto({
      apiKey: opts.apiKey,
      baseUrl,
      all: !useInstalledOnly,
      continueOnError: true,
      includePlugins,
      yes: opts.yes,
      dryRun: opts.dryRun,
      silent: opts.silent,
      force: opts.force,
      only: opts.only,
      skip: opts.skip,
      discovery: preDiscovery ?? undefined,
      prefetchedValidation: opts.dryRun ? undefined : (keyValidation ?? undefined),
      ctx,
    });
    postInstallDiscovery = batch.after;
    const gw = batch.install ?? { items: [], allOk: true, targets: [] as string[] };
    const okCount = gw.items.filter((i) => i.success).length;
    const label = includePlugins ? "apps+plugins" : "apps";
    steps.push({
      name: "gateway auto",
      ok: gw.allOk,
      detail:
        gw.targets.length === 0
          ? "không có app cần cài"
          : `${okCount}/${gw.items.length} ${label}`,
    });
  } else {
    steps.push({ name: "gateway auto", ok: true, detail: "skipped" });
  }

  if (opts.dryRun) {
    steps.push({ name: "check", ok: true, detail: "bỏ qua khi dry-run" });
  } else {
    const health = await runHealthCheck({ authLocalOnly: true, toolsOnly: true, ctx });
    steps.push({ name: "check", ok: health.authOk, detail: formatHealthDetail(health) });
  }

  if (!opts.skipCompletion) {
    try {
      const { installAllCompletions } = await import("./completion-install");
      const results = await installAllCompletions();
      const shells = results.map((r) => r.shell).join(",");
      steps.push({
        name: "completion install",
        ok: true,
        detail: shells,
      });
    } catch (e: unknown) {
      steps.push({
        name: "completion install",
        ok: false,
        detail: e instanceof Error ? e.message : String(e),
      });
    }
  }

  const discovery = postInstallDiscovery ?? preDiscovery ?? (await discoverInstalledTools({ ctx }));

  if (!opts.skipConfigure && !opts.dryRun) {
    try {
      const v = await verifyConfiguration({
        apiKey: opts.apiKey,
        baseUrl: opts.baseUrl,
        prefetchedModels: keyValidation?.models,
      });
      if (v.keyValid) {
        const bad = v.toolModels.filter((t) => !t.ok);
        steps.push({
          name: "verify",
          ok: bad.length === 0,
          detail:
            bad.length === 0
              ? `key sống, ${v.modelCount} model khả dụng`
              : `${bad.length} tool có model không còn tồn tại`,
        });
      } else {
        steps.push({
          name: "verify",
          ok: false,
          detail: v.error || "key không gọi được API",
        });
      }
    } catch (e: any) {
      steps.push({ name: "verify", ok: false, detail: e?.message || "không xác minh được" });
    }
  }

  const gateway = summarizeGatewayPending(discovery);

  return {
    success: evaluateInitSuccess(steps, { skipConfigure: opts.skipConfigure }),
    steps,
    durationMs: Math.round(performance.now() - t0),
    gateway,
  };
}

export async function runUserSetup(opts: InitOptions): Promise<InitResult> {
  return runInit({
    ...opts,
    yes: opts.yes,
    skipCompletion: opts.skipCompletion ?? true,
    skipCliCheck: opts.skipCliCheck ?? true,
  });
}
