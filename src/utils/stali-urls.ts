import {
  STALI_ANTHROPIC_BASE_URL,
  STALI_OPENAI_BASE_URL,
  STALI_MODELS_ENDPOINT,
} from "../constants/api";

export interface StaliResolvedUrls {
  openAiBaseUrl: string;
  anthropicBaseUrl: string;
  modelsEndpoint: string;
}

const DEFAULT_URLS: StaliResolvedUrls = {
  openAiBaseUrl: STALI_OPENAI_BASE_URL,
  anthropicBaseUrl: STALI_ANTHROPIC_BASE_URL,
  modelsEndpoint: STALI_MODELS_ENDPOINT,
};

export function resolveStaliUrls(baseUrl?: string): StaliResolvedUrls {
  const trimmed = baseUrl?.trim();
  if (!trimmed) {
    return DEFAULT_URLS;
  }

  const normalized = trimmed.replace(/\/+$/, "");
  let openAiBaseUrl = normalized;
  let anthropicBaseUrl = normalized;

  if (normalized.endsWith("/v1")) {
    anthropicBaseUrl = normalized.slice(0, -3);
  } else {
    openAiBaseUrl = `${normalized}/v1`;
  }

  return {
    openAiBaseUrl,
    anthropicBaseUrl,
    modelsEndpoint: `${openAiBaseUrl}/models`,
  };
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function isStaliLikeUrl(url?: string, urls?: StaliResolvedUrls): boolean {
  if (!url) return false;
  const host = hostOf(url);
  if (!host) return false;
  const resolved = urls ?? DEFAULT_URLS;
  return (
    host === "api.stali.vn" ||
    host === hostOf(resolved.openAiBaseUrl) ||
    host === hostOf(resolved.anthropicBaseUrl)
  );
}
