import { buildManualToolGuide } from "../../constants/tools";
import { resolveStaliUrls } from "../../utils/stali-urls";
import { getToolById } from "../../utils/tool-utils";
import { maskToken } from "../../utils/token";

export function buildToolConfigPreview(
  toolId: string,
  apiKey: string,
  model: string,
  baseUrl?: string
): Record<string, unknown> {
  const urls = resolveStaliUrls(baseUrl);
  const masked = apiKey ? maskToken(apiKey) : "sk-stali-...";
  const tool = getToolById(toolId);

  switch (toolId) {
    case "claude":
      return {
        hasCompletedOnboarding: true,
        env: {
          ANTHROPIC_BASE_URL: urls.anthropicBaseUrl,
          ANTHROPIC_AUTH_TOKEN: masked,
          API_TIMEOUT_MS: "600000",
          ANTHROPIC_MODEL: model,
        },
      };
    case "codex":
      return {
        model,
        model_provider: "stali",
        model_providers: {
          stali: {
            name: "Stali API",
            base_url: urls.openAiBaseUrl,
            wire_api: "responses",
          },
        },
        auth: { OPENAI_API_KEY: masked },
      };
    case "openclaw":
      return {
        models: {
          providers: {
            stali: {
              baseUrl: urls.openAiBaseUrl,
              apiKey: masked,
              api: "openai-completions",
              models: [{ id: model, name: model }],
            },
          },
        },
        agents: { defaults: { model: { primary: `stali/${model}` } } },
      };
    case "deepseek-tui":
      return {
        provider: "openai",
        base_url: urls.openAiBaseUrl,
        api_key: masked,
        model,
      };
    case "grok-build":
      return {
        models: { default: model },
        model_providers: {
          stali: {
            api_base_url: urls.openAiBaseUrl,
            api_key: masked,
            api_backend: "chat_completions",
          },
        },
      };
    case "jcode":
      return {
        provider: { default_provider: "stali", default_model: model },
        providers: {
          stali: {
            type: "openai-compatible",
            base_url: urls.openAiBaseUrl,
            api_key: masked,
            models: [{ id: model }],
          },
        },
      };
    case "qwen":
      return {
        security: {
          auth: {
            selectedType: "openai",
            apiKey: masked,
            baseUrl: urls.openAiBaseUrl,
          },
        },
        model: { name: model },
      };
    case "opencode":
    case "kilo":
      return {
        model: `stali/${model}`,
        provider: {
          stali: {
            npm: "@ai-sdk/openai-compatible",
            name: "Stali API",
            options: {
              baseURL: urls.openAiBaseUrl,
              apiKey: masked,
            },
            models: { [model]: { name: model } },
          },
        },
      };
    case "cline":
      return {
        version: 1,
        lastUsedProvider: "anthropic",
        providers: {
          anthropic: {
            settings: {
              provider: "anthropic",
              apiKey: masked,
              baseUrl: urls.anthropicBaseUrl,
              model,
            },
            tokenSource: "manual",
          },
        },
      };
    case "roo":
      return {
        providerProfiles: {
          currentApiConfigName: "stali",
          apiConfigs: {
            stali: {
              apiProvider: "anthropic",
              apiKey: masked,
              anthropicBaseUrl: urls.anthropicBaseUrl,
              apiModelId: model,
            },
          },
        },
      };
    case "droid":
      return {
        customModels: [
          {
            model,
            displayName: `Stali: ${model}`,
            provider: "generic-chat-completion-api",
            baseUrl: urls.openAiBaseUrl,
            apiKey: masked,
          },
        ],
      };
    case "cowork":
      return {
        manual: true,
        guide: buildManualToolGuide("cowork", urls.anthropicBaseUrl),
      };
    case "gemini":
      return {
        manual: true,
        guide: buildManualToolGuide("gemini", urls.anthropicBaseUrl),
      };
    case "aider":
      return {
        "openai-api-base": urls.openAiBaseUrl,
        "openai-api-key": masked,
        model: `openai/${model}`,
      };
    case "crush":
      return {
        providers: {
          stali: {
            name: "Stali API",
            type: "openai-compat",
            base_url: urls.openAiBaseUrl,
            api_key: masked,
            models: [{ id: model, name: model, context_window: 200000, default_max_tokens: 16384 }],
          },
        },
        models: { large: { provider: "stali", model } },
      };
    case "goose":
      return {
        name: "custom_stali",
        engine: "openai",
        display_name: "Stali API",
        base_url: `${urls.openAiBaseUrl}/chat/completions`,
        headers: { Authorization: `Bearer ${masked}` },
        models: [{ name: model, context_limit: 200000 }],
        supports_streaming: true,
        requires_auth: false,
      };
    case "continue":
      return {
        name: "Local Config",
        version: "1.0.0",
        schema: "v1",
        models: [
          { name: "Stali", provider: "openai", model, apiBase: urls.openAiBaseUrl, apiKey: masked, roles: ["chat", "edit", "apply"] },
        ],
      };
    case "zed":
      return {
        language_models: {
          openai_compatible: {
            stali: {
              api_url: urls.openAiBaseUrl,
              available_models: [{ name: model, display_name: model, max_tokens: 200000 }],
            },
          },
        },
        agent: { default_model: { provider: "stali", model } },
        env: { STALI_API_KEY: masked },
      };
    default:
      return {
        tool: tool?.name || toolId,
        model,
        configFile: tool?.configFile,
        baseUrl: urls.openAiBaseUrl,
      };
  }
}

function anthropicEnvPreview(masked: string, model: string, anthropicBaseUrl: string) {
  return {
    hasCompletedOnboarding: true,
    env: {
      ANTHROPIC_BASE_URL: anthropicBaseUrl,
      ANTHROPIC_AUTH_TOKEN: masked,
      ANTHROPIC_MODEL: model,
      API_TIMEOUT_MS: "600000",
    },
  };
}
