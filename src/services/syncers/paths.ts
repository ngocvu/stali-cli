
import fs from "fs/promises";
import { existsSync } from "fs";
import { readFileSync } from "fs";
import os from "os";
import path from "path";
import { parseJsoncText } from "../../utils/jsonc";
import { gooseProvidersDir } from "./goose";
import { zedSettingsPath } from "./zed";

export type PathConfidence = "verified" | "convention" | "unverified";

export interface PathCandidate {

  path: string;

  note: string;

  legacy?: boolean;
}

export interface ToolPathInfo {
  toolId: string;

  chosen: string;

  exists: boolean;

  confidence: PathConfidence;

  candidates: PathCandidate[];

  note?: string;
}

const HOME = () => os.homedir();

function xdgConfigHome(): string {
  return process.env.XDG_CONFIG_HOME?.trim() || path.join(HOME(), ".config");
}

function appDataDir(): string {

  return process.env.APPDATA?.trim() || path.join(HOME(), "AppData", "Roaming");
}

export function ideGlobalStorageRoots(): string[] {
  const home = HOME();
  const roots: string[] = [];
  if (process.platform === "darwin") {
    const base = path.join(home, "Library", "Application Support");
    for (const app of ["Code", "Code - Insiders", "VSCodium", "Cursor", "Windsurf"]) {
      roots.push(path.join(base, app, "User", "globalStorage"));
    }
  } else if (process.platform === "win32") {
    for (const app of ["Code", "Code - Insiders", "VSCodium", "Cursor", "Windsurf"]) {
      roots.push(path.join(appDataDir(), app, "User", "globalStorage"));
    }
  } else {
    const base = xdgConfigHome();
    for (const app of ["Code", "Code - Insiders", "VSCodium", "Cursor", "Windsurf"]) {
      roots.push(path.join(base, app, "User", "globalStorage"));
    }
  }
  return roots;
}

export function ideUserDirs(): string[] {
  return ideGlobalStorageRoots().map((root) => path.dirname(root));
}

export const ROO_AUTO_IMPORT_KEY = "roo-cline.autoImportSettingsPath";

export const ROO_DEFAULT_IMPORT_PATH = () => path.join(HOME(), ".roo", "stali-roo-settings.json");

export function readRooAutoImportPointer(): string | null {
  for (const dir of ideUserDirs()) {
    try {
      const text = readFileSync(path.join(dir, "settings.json"), "utf-8");
      const value = parseJsoncText<Record<string, unknown>>(text).data?.[ROO_AUTO_IMPORT_KEY];
      if (typeof value === "string" && value.trim()) {
        const v = value.trim();
        return v.startsWith("~") ? path.join(HOME(), v.slice(1)) : path.resolve(v);
      }
    } catch {
      continue;
    }
  }
  return null;
}

export function clineDataDir(): string {
  const data = process.env.CLINE_DATA_DIR?.trim();
  if (data) return data;
  const dir = process.env.CLINE_DIR?.trim();
  return dir ? path.join(dir, "data") : path.join(HOME(), ".cline", "data");
}

export const VSCODE_EXTENSION_IDS: Record<string, string[]> = {
  cline: ["saoudrizwan.claude-dev"],
  roo: ["rooveterinaryinc.roo-cline"],
  kilo: ["kilocode.kilo-code"],
  continue: ["continue.continue"],
};

export async function findVscodeExtensionDir(
  toolId: string
): Promise<{ dir: string; extensionId: string } | null> {
  const ids = VSCODE_EXTENSION_IDS[toolId];
  if (!ids) return null;
  for (const root of ideGlobalStorageRoots()) {
    for (const id of ids) {
      const dir = path.join(root, id);
      try {
        const st = await fs.stat(dir);
        if (st.isDirectory()) return { dir, extensionId: id };
      } catch {
        
      }
    }
  }
  return null;
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

interface PathSpec {
  confidence: PathConfidence;

  candidates: () => PathCandidate[];
  note?: string;
}

const SPECS: Record<string, PathSpec> = {
  claude: {
    confidence: "verified",
    candidates: () => [
      {
        path: path.join(process.env.CLAUDE_CONFIG_DIR?.trim() || path.join(HOME(), ".claude"), "settings.json"),
        note: "code.claude.com/docs/en/settings (CLAUDE_CONFIG_DIR đổi thư mục gốc)",
      },
    ],
    note: "[CC] đọc `env` trong file này — đã kiểm chứng trên máy chạy thật",
  },
  codex: {
    confidence: "verified",
    candidates: () => [
      {
        path: path.join(process.env.CODEX_HOME?.trim() || path.join(HOME(), ".codex"), "config.toml"),
        note: "codex đọc $CODEX_HOME/config.toml, mặc định ~/.codex",
      },
    ],
    note: "Codex cần cả config.toml (model_provider) và auth.json (OPENAI_API_KEY)",
  },
  qwen: {
    confidence: "verified",
    candidates: () => [
      {
        path: path.join(HOME(), ".qwen", "settings.json"),
        note: "Qwen Code tạo ~/.qwen; bundle có i18n 'edit ~/.qwen/settings.json' (đã kiểm chứng)",
      },
    ],
    note:
      "Qwen Code lưu vào ~/.qwen/settings.json — schema: " +
      "modelProviders.openai[{id,envKey,baseUrl}] + env.<envKey> + security.auth.selectedType + model.name",
  },
  opencode: {
    confidence: "verified",
    candidates: () => {
      const dir = path.join(xdgConfigHome(), "opencode");
      return [
        { path: path.join(dir, "opencode.json"), note: "docs opencode.ai/docs/config: ~/.config/opencode/opencode.json(c)" },
        { path: path.join(dir, "opencode.jsonc"), note: "biến thể JSONC của cùng file cấu hình" },
        { path: path.join(dir, "config.json"), note: "tên cũ của stali-cli — OpenCode không liệt kê trong docs", legacy: true },
        { path: path.join(HOME(), ".opencode", "config.json"), note: "đường dẫn cũ của stali-cli — tool dùng XDG", legacy: true },
      ];
    },
    note:
      "OpenCode đọc `~/.config/opencode/opencode.json(c)` (XDG_CONFIG_HOME). Provider tự khai trong " +
      "`provider.<id>` (npm/options.baseURL/apiKey/models), model mặc định `model: \"<provider>/<model>\"`.",
  },
  "deepseek-tui": {
    confidence: "verified",
    candidates: () => {
      const legacy = path.join(HOME(), ".deepseek", "config.toml");
      const current = path.join(HOME(), ".codewhale", "config.toml");
      return existsSync(current)
        ? [
            { path: current, note: "Codewhale (DeepSeek TUI đổi tên) — ưu tiên khi đã tồn tại" },
            { path: legacy, note: "đường dẫn cũ của DeepSeek TUI" },
          ]
        : [{ path: legacy, note: "DeepSeek TUI đọc ~/.deepseek/config.toml; Codewhale dùng làm fallback" }];
    },
    note:
      "DeepSeek TUI (Hmbown/DeepSeek-TUI, nay là Codewhale) dùng TOML: `provider = \"openai\"` + " +
      "`[providers.openai] api_key/base_url` + `default_text_model`.",
  },
  cline: {
    confidence: "verified",
    candidates: () => [
      {
        path: path.join(clineDataDir(), "settings", "providers.json"),
        note: "docs.cline.bot cli-reference: ~/.cline/data/settings/providers.json (extension VS Code dùng chung qua SDK)",
      },
      { path: path.join(HOME(), ".vscode", "cline_settings.json"), note: "đường dẫn cũ của stali-cli — Cline không đọc", legacy: true },
    ],
    note:
      "Cline (CLI và extension VS Code) đọc `providers.json` {version, lastUsedProvider, providers.<id>.settings}. " +
      "Cần mở lại cửa sổ VS Code để extension nạp lại.",
  },
  roo: {
    confidence: "convention",
    candidates: () => {
      const pointer = readRooAutoImportPointer();
      const out: PathCandidate[] = [];
      if (pointer) out.push({ path: pointer, note: `${ROO_AUTO_IMPORT_KEY} trong VS Code settings.json` });
      out.push({ path: ROO_DEFAULT_IMPORT_PATH(), note: "file import do stali-cli tạo, trỏ bằng roo-cline.autoImportSettingsPath" });
      for (const root of ideGlobalStorageRoots()) {
        out.push({ path: path.join(root, "rooveterinaryinc.roo-cline", "roo_settings.json"), note: "đường dẫn cũ của stali-cli — Roo không đọc", legacy: true });
      }
      out.push({ path: path.join(HOME(), ".vscode", "roo_settings.json"), note: "đường dẫn cũ của stali-cli — Roo không đọc", legacy: true });
      return out;
    },
    note:
      "Roo Code lưu profile trong VS Code secrets, không có file cấu hình trực tiếp. stali-cli ghi file import " +
      "(providerProfiles/globalSettings) và đặt `roo-cline.autoImportSettingsPath`; Roo nạp file khi VS Code khởi động lại.",
  },
  kilo: {
    confidence: "verified",
    candidates: () => {
      const dir = path.join(xdgConfigHome(), "kilo");
      return [
        { path: path.join(dir, "kilo.json"), note: "docs kilo.ai: ~/.config/kilo/kilo.json[c]" },
        { path: path.join(dir, "kilo.jsonc"), note: "biến thể JSONC của cùng file cấu hình" },
        { path: path.join(HOME(), ".kilo", "config.json"), note: "đường dẫn cũ của stali-cli — Kilo không đọc", legacy: true },
      ];
    },
    note: "Kilo CLI (fork OpenCode) đọc `~/.config/kilo/kilo.json[c]`, cùng schema provider/model như OpenCode.",
  },
  openclaw: {
    confidence: "verified",
    candidates: () => [
      {
        path: process.env.OPENCLAW_CONFIG_PATH?.trim() || path.join(HOME(), ".openclaw", "openclaw.json"),
        note: "docs.openclaw.ai/gateway/configuration-reference (JSON5; OPENCLAW_CONFIG_PATH ghi đè)",
      },
      {
        path: path.join(HOME(), ".openclaw", "config.json"),
        note: "đường dẫn cũ của stali-cli — OpenClaw KHÔNG đọc",
        legacy: true,
      },
    ],
    note:
      "OpenClaw đọc `~/.openclaw/openclaw.json` (JSON5). Provider khai trong " +
      "`models.providers.<id>` (baseUrl/apiKey/api); model mặc định ở " +
      "`agents.defaults.model.primary`.",
  },
  "grok-build": {
    confidence: "verified",
    candidates: () => [
      {
        path: path.join(HOME(), ".grok", "config.toml"),
        note: "đã đối chiếu @xai-official/grok@1.0.60 (binary grok-native)",
      },
    ],
    note:
      "Grok CLI đọc `~/.grok/config.toml`: `[model_providers.<id>]` " +
      "(api_base_url, api_key, api_backend) + `[models].default`. " +
      "Key cũng nhận qua biến môi trường XAI_API_KEY.",
  },
  droid: {
    confidence: "verified",
    candidates: () => [
      {
        path: path.join(HOME(), ".factory", "settings.json"),
        note: "đã đối chiếu droid@0.243.0 + docs BYOK (khoá camelCase)",
      },
      {
        path: path.join(HOME(), ".factory", "config.json"),
        note: "file cấu hình cũ của Droid — tool vẫn đọc (khoá snake_case)",
      },
      {
        path: path.join(HOME(), ".droid", "config.json"),
        note: "đường dẫn cũ của stali-cli — Droid KHÔNG đọc",
        legacy: true,
      },
    ],
    note:
      "Factory Droid đọc `~/.factory/settings.json`, khoá `customModels[]` " +
      "(model, displayName, provider, baseUrl, apiKey).",
  },
  cowork: {
    confidence: "unverified",
    candidates: () => [
      { path: path.join(HOME(), ".cowork", "settings.json"), note: "file giả do stali-cli bản cũ tạo — Cowork không đọc", legacy: true },
    ],
    note:
      "Cowork nằm trong Claude Desktop, không có file cấu hình để CLI ghi — " +
      "cấu hình thủ công trong giao diện hoặc MDM (Base URL https://api.stali.vn, giao thức Anthropic).",
  },
  jcode: {
    confidence: "verified",
    candidates: () => [
      {
        path: path.join(HOME(), ".jcode", "config.toml"),
        note: "đã đối chiếu @1jehuang/jcode-darwin-arm64@1.2.0 (binary)",
      },
    ],
    note:
      "jcode đọc `~/.jcode/config.toml`: `[provider]` (default_provider/default_model) + " +
      "`[providers.<id>]` (type, base_url, api_key) + `[[providers.<id>.models]]`.",
  },
  gemini: {
    confidence: "convention",
    candidates: () => [
      {
        path: path.join(process.env.GEMINI_CLI_HOME?.trim() || HOME(), ".gemini", "settings.json"),
        note: "docs gemini-cli: ~/.gemini/settings.json (GEMINI_CLI_HOME đổi thư mục gốc)",
      },
    ],
    note:
      "Gemini CLI chỉ nói giao thức Gemini API của Google (GOOGLE_GEMINI_BASE_URL chỉ đổi địa chỉ API Gemini) — " +
      "không có base URL OpenAI/Anthropic nên stali-cli không ghi được, cần thao tác tay.",
  },
  aider: {
    confidence: "verified",
    candidates: () => [
      {
        path: process.env.AIDER_CONFIG_FILE?.trim() || path.join(HOME(), ".aider.conf.yml"),
        note: "aider.chat/docs/config/aider_conf.html: ~/.aider.conf.yml (AIDER_CONFIG_FILE ghi đè)",
      },
    ],
    note:
      "Aider đọc `~/.aider.conf.yml` (rồi tới gốc git repo/thư mục hiện tại, file sau ưu tiên hơn): " +
      "`openai-api-base`, `openai-api-key`, `model: openai/<model>`.",
  },
  crush: {
    confidence: "verified",
    candidates: () => [
      {
        path: path.join(
          process.env.CRUSH_GLOBAL_CONFIG?.trim() || path.join(xdgConfigHome(), "crush"),
          "crush.json"
        ),
        note: "docs charmbracelet/crush: crush.json cạnh crushrc (CRUSH_GLOBAL_CONFIG/XDG_CONFIG_HOME)",
      },
    ],
    note:
      "Crush đọc `crush.json` (định dạng JSON cũ, vẫn được hỗ trợ): `providers.<id>` " +
      "(type, base_url, api_key, models[]) + `models.large/small` {provider, model}.",
  },
  goose: {
    confidence: "verified",
    candidates: () => [
      {
        path: path.join(gooseProvidersDir(), "custom_stali.json"),
        note: "block.github.io/goose providers: custom_providers/<name>.json (Windows: %APPDATA%\\Block\\goose\\config)",
      },
    ],
    note:
      "Goose nạp provider tuỳ chỉnh từ `custom_providers/custom_stali.json` (engine openai, base_url đầy đủ tới /chat/completions). " +
      "Khoá API ghi qua `headers.Authorization` trong chính file này; chọn provider bằng `goose session --provider custom_stali`.",
  },
  continue: {
    confidence: "verified",
    candidates: () => [
      {
        path: path.join(HOME(), ".continue", "config.yaml"),
        note: "docs.continue.dev reference: ~/.continue/config.yaml (config.json là định dạng cũ)",
      },
    ],
    note:
      "Continue đọc `~/.continue/config.yaml`: `models[]` {name, provider: openai, model, apiBase, apiKey, roles}. " +
      "Ghi lại bằng YAML chuẩn nên comment trong file bị mất (có backup).",
  },
  zed: {
    confidence: "verified",
    candidates: () => [
      {
        path: zedSettingsPath(),
        note: "zed.dev docs: settings.json (Linux/macOS ~/.config/zed, Windows %APPDATA%\\Zed), JSONC",
      },
    ],
    note:
      "Zed đọc `language_models.openai_compatible.<id>` {api_url, available_models[]} và `agent.default_model`. " +
      "Khoá API KHÔNG nằm trong settings.json: đặt biến môi trường STALI_API_KEY hoặc nhập trong Agent Panel.",
  },
};

export function hasPathSpec(toolId: string): boolean {
  return Boolean(SPECS[toolId]);
}

export async function resolveToolConfigPath(toolId: string): Promise<ToolPathInfo | null> {
  const spec = SPECS[toolId];
  if (!spec) return null;

  const candidates = spec.candidates();
  const preferred = candidates.filter((c) => !c.legacy);
  const pool = preferred.length > 0 ? preferred : candidates;

  let chosen = pool[0]?.path ?? candidates[0]?.path ?? "";
  let found = false;
  let note = spec.note;

  for (const c of pool) {
    if (await pathExists(c.path)) {
      chosen = c.path;
      found = true;
      break;
    }
  }

  if (!found) {
    const legacyExists = candidates.some((c) => c.legacy);
    if (legacyExists && preferred.length > 0) {
      note =
        (spec.note ? spec.note + " " : "") +
        `Lưu ý: còn file cũ ở đường dẫn SAI do bản stali-cli trước tạo ra — sẽ ghi vào đường dẫn đúng ở trên.`;
    }
  }

  return {
    toolId,
    chosen,
    exists: found,
    confidence: spec.confidence,
    candidates,
    note,
  };
}

export async function resolveAllToolPaths(): Promise<ToolPathInfo[]> {
  const ids = Object.keys(SPECS);
  const out: ToolPathInfo[] = [];
  for (const id of ids) {
    const info = await resolveToolConfigPath(id);
    if (info) out.push(info);
  }
  return out;
}

export async function resolveVscodeExtensionPath(
  toolId: string
): Promise<string | null> {
  const hit = await findVscodeExtensionDir(toolId);
  return hit?.dir ?? null;
}
