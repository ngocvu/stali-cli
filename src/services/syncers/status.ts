import { isStaliLikeUrl } from "../../utils/stali-urls";
import { readJsonFile, readTomlFile } from "../../utils/file";
import fs from "fs/promises";
import { readAiderKeys } from "./aider";
import { readContinueYaml, isStaliModelEntry } from "./continue";
import { ZED_API_KEY_ENV } from "./zed";
import { STALI_PROVIDER_ID } from "../../constants/tool-providers";
import type { DoctorStatusContext } from "./status-context";

export interface ToolSyncStatus {
  configured: boolean;
  endpoint?: string;
  model?: string;
  apiKeyPresent?: boolean;
}

function matchStali(url?: string, ctx?: DoctorStatusContext): boolean {
  return isStaliLikeUrl(url, ctx?.urls);
}

export async function detectAnthropicEnvJsonStatus(
  configPath: string,
  ctx?: DoctorStatusContext
): Promise<ToolSyncStatus> {
  const data = await readJsonFile(configPath);
  const env = data?.env;
  if (!env || typeof env !== "object") {
    return { configured: false };
  }
  const configured = matchStali(env.ANTHROPIC_BASE_URL, ctx);
  return {
    configured,
    endpoint: env.ANTHROPIC_BASE_URL,
    model: env.ANTHROPIC_MODEL || data?.model,
    apiKeyPresent: Boolean(env.ANTHROPIC_AUTH_TOKEN),
  };
}

export async function detectOpenAiProviderJsonStatus(
  configPath: string,
  ctx?: DoctorStatusContext
): Promise<ToolSyncStatus> {
  const data = await readJsonFile(configPath);
  const stali = data?.provider?.stali;
  const endpoint = stali?.options?.baseURL;
  const model = typeof data?.model === "string" ? data.model : undefined;
  const selected = model?.startsWith("stali/") ?? false;
  return {
    configured: Boolean(stali) && (matchStali(endpoint, ctx) || selected),
    endpoint,
    model: selected ? model!.slice("stali/".length) : model,
    apiKeyPresent: Boolean(stali?.options?.apiKey),
  };
}

export async function detectClineProvidersStatus(
  configPath: string,
  ctx?: DoctorStatusContext
): Promise<ToolSyncStatus> {
  const data = await readJsonFile(configPath);
  const settings = data?.providers?.anthropic?.settings;
  const endpoint = settings?.baseUrl;
  return {
    configured: matchStali(endpoint, ctx),
    endpoint,
    model: settings?.model,
    apiKeyPresent: Boolean(settings?.apiKey || settings?.auth?.apiKey),
  };
}

export async function detectRooImportStatus(
  configPath: string,
  ctx?: DoctorStatusContext
): Promise<ToolSyncStatus> {
  const data = await readJsonFile(configPath);
  const profile = data?.providerProfiles?.apiConfigs?.stali;
  const endpoint = profile?.anthropicBaseUrl;
  return {
    configured: matchStali(endpoint, ctx),
    endpoint,
    model: profile?.apiModelId,
    apiKeyPresent: Boolean(profile?.apiKey),
  };
}

export async function detectVsCodeAgentJsonStatus(
  configPath: string,
  ctx?: DoctorStatusContext
): Promise<ToolSyncStatus> {
  const data = await readJsonFile(configPath);
  const configured = matchStali(data?.anthropicBaseUrl, ctx);
  return {
    configured,
    endpoint: data?.anthropicBaseUrl,
    model: data?.anthropicModelId || data?.openAiModelId,
    apiKeyPresent: Boolean(data?.anthropicApiKey),
  };
}

export async function detectOpenAiTomlStatus(
  configPath: string,
  ctx?: DoctorStatusContext
): Promise<ToolSyncStatus> {
  const data = await readTomlFile(configPath);
  if (!data) return { configured: false };
  const openai = data.providers?.openai;
  const endpoint = openai?.base_url ?? data.base_url ?? data.model_providers?.stali?.base_url;
  const configured =
    matchStali(endpoint, ctx) ||
    data.model_provider === "stali" ||
    Boolean(data.model_providers?.stali);
  return {
    configured,
    endpoint,
    model: data.default_text_model ?? data.model,
    apiKeyPresent: Boolean(openai?.api_key ?? data.api_key),
  };
}

export async function detectCodexTomlStatus(
  configPath: string,
  authPath: string,
  ctx?: DoctorStatusContext
): Promise<ToolSyncStatus> {
  const data = await readTomlFile(configPath);
  const auth = await readJsonFile(authPath);
  if (!data) return { configured: false, apiKeyPresent: Boolean(auth?.OPENAI_API_KEY) };
  const endpoint = data.model_providers?.stali?.base_url;
  const configured =
    data.model_provider === "stali" ||
    Boolean(data.model_providers?.stali) ||
    matchStali(endpoint, ctx);
  return {
    configured,
    endpoint,
    model: data.model,
    apiKeyPresent: Boolean(auth?.OPENAI_API_KEY),
  };
}

export async function detectDroidJsonStatus(
  configPath: string,
  ctx?: DoctorStatusContext
): Promise<ToolSyncStatus> {
  const data = await readJsonFile(configPath);
  const models: any[] = Array.isArray(data?.customModels) ? data.customModels : [];
  const hit = models.find((m) => matchStali(m?.baseUrl, ctx));
  return {
    configured: Boolean(hit),
    endpoint: hit?.baseUrl,
    model: hit?.model,
    apiKeyPresent: Boolean(hit?.apiKey),
  };
}

export async function detectOpenClawStatus(
  configPath: string,
  ctx?: DoctorStatusContext
): Promise<ToolSyncStatus> {
  const data = await readJsonFile(configPath);
  const provider = data?.models?.providers?.[STALI_PROVIDER_ID];
  const ref: string | undefined = data?.agents?.defaults?.model?.primary;
  const model =
    typeof ref === "string" && ref.startsWith(`${STALI_PROVIDER_ID}/`)
      ? ref.slice(STALI_PROVIDER_ID.length + 1)
      : undefined;
  return {
    configured: Boolean(provider) || matchStali(provider?.baseUrl, ctx),
    endpoint: provider?.baseUrl,
    model,
    apiKeyPresent: Boolean(provider?.apiKey),
  };
}

export async function detectGrokTomlStatus(
  configPath: string,
  ctx?: DoctorStatusContext
): Promise<ToolSyncStatus> {
  const data = await readTomlFile<any>(configPath);
  const provider = data?.model_providers?.[STALI_PROVIDER_ID];
  return {
    configured: Boolean(provider) || matchStali(provider?.api_base_url, ctx),
    endpoint: provider?.api_base_url,
    model: data?.models?.default,
    apiKeyPresent: Boolean(provider?.api_key),
  };
}

export async function detectJcodeTomlStatus(
  configPath: string,
  ctx?: DoctorStatusContext
): Promise<ToolSyncStatus> {
  const data = await readTomlFile<any>(configPath);
  const provider = data?.providers?.[STALI_PROVIDER_ID];
  return {
    configured:
      data?.provider?.default_provider === STALI_PROVIDER_ID ||
      Boolean(provider) ||
      matchStali(provider?.base_url, ctx),
    endpoint: provider?.base_url,
    model: data?.provider?.default_model,
    apiKeyPresent: Boolean(provider?.api_key),
  };
}

export async function detectQwenJsonStatus(
  configPath: string,
  ctx?: DoctorStatusContext
): Promise<ToolSyncStatus> {
  const data = await readJsonFile(configPath);
  const auth = data?.security?.auth;
  const models: any[] = Array.isArray(data?.modelProviders?.openai) ? data.modelProviders.openai : [];
  const entry =
    models.find((m) => m?.envKey === "STALI_API_KEY") ??
    models.find((m) => matchStali(m?.baseUrl, ctx));
  const endpoint = entry?.baseUrl ?? auth?.baseUrl ?? data?.model?.baseUrl;
  const envKeyName = entry?.envKey;
  return {
    configured: Boolean(entry) || matchStali(endpoint, ctx),
    endpoint,
    model: data?.model?.name,
    apiKeyPresent: Boolean((envKeyName && data?.env?.[envKeyName]) || auth?.apiKey),
  };
}

export async function detectAiderYamlStatus(
  configPath: string,
  ctx?: DoctorStatusContext
): Promise<ToolSyncStatus> {
  const text = await fs.readFile(configPath, "utf-8").catch(() => "");
  const keys = readAiderKeys(text);
  const model = keys.model?.startsWith("openai/") ? keys.model.slice("openai/".length) : keys.model;
  return {
    configured: matchStali(keys["openai-api-base"], ctx),
    endpoint: keys["openai-api-base"],
    model,
    apiKeyPresent: Boolean(keys["openai-api-key"]),
  };
}

export async function detectCrushJsonStatus(
  configPath: string,
  ctx?: DoctorStatusContext
): Promise<ToolSyncStatus> {
  const data = await readJsonFile(configPath);
  const provider = data?.providers?.[STALI_PROVIDER_ID];
  const large = data?.models?.large;
  return {
    configured: Boolean(provider) || matchStali(provider?.base_url, ctx),
    endpoint: provider?.base_url,
    model: large?.provider === STALI_PROVIDER_ID ? large.model : undefined,
    apiKeyPresent: Boolean(provider?.api_key),
  };
}

export async function detectGooseJsonStatus(
  configPath: string,
  ctx?: DoctorStatusContext
): Promise<ToolSyncStatus> {
  const data = await readJsonFile(configPath);
  const endpoint = data?.base_url;
  return {
    configured: matchStali(endpoint, ctx),
    endpoint,
    model: data?.models?.[0]?.name,
    apiKeyPresent: Boolean(data?.headers?.Authorization),
  };
}

export async function detectContinueYamlStatus(
  configPath: string,
  ctx?: DoctorStatusContext
): Promise<ToolSyncStatus> {
  const { data } = await readContinueYaml(configPath);
  const entry = (Array.isArray(data?.models) ? data!.models : []).find(isStaliModelEntry);
  return {
    configured: Boolean(entry) && matchStali(entry.apiBase, ctx),
    endpoint: entry?.apiBase,
    model: entry?.model,
    apiKeyPresent: Boolean(entry?.apiKey),
  };
}

export async function detectZedJsonStatus(
  configPath: string,
  ctx?: DoctorStatusContext
): Promise<ToolSyncStatus> {
  const data = await readJsonFile(configPath);
  const provider = data?.language_models?.openai_compatible?.[STALI_PROVIDER_ID];
  const endpoint = provider?.api_url;
  const selected = data?.agent?.default_model;
  return {
    configured: Boolean(provider) && matchStali(endpoint, ctx),
    endpoint,
    model: selected?.provider === STALI_PROVIDER_ID ? selected.model : undefined,
    apiKeyPresent: Boolean(process.env[ZED_API_KEY_ENV]?.trim()),
  };
}
