
export const TOOL_BINARY_NAMES: Record<string, string[]> = {
  claude: ["claude", "claude-code"],
  codex: ["codex"],
  openclaw: ["openclaw"],
  "deepseek-tui": ["deepseek", "deepseek-tui"],
  qwen: ["qwen", "qwen-code"],
  opencode: ["opencode"],
  kilo: ["kilo", "kilocode"],
  droid: ["droid", "factory-droid"],
  cline: ["cline"],
  roo: ["roo"],
  "grok-build": ["grok", "grok-build"],
  cowork: ["cowork"],
  jcode: ["jcode", "@1jehuang/jcode"],
  gemini: ["gemini"],
  aider: ["aider", "aider-chat"],
  crush: ["crush"],
  goose: ["goose"],
  continue: ["cn"],
  zed: ["zed", "zeditor", "zed-editor"],
};

export const TOOL_PROCESS_MARKERS: Record<string, string[]> = {
  claude: ["claude-code", "@anthropic-ai/claude", "anthropic.claude"],
  codex: ["@openai/codex", "openai.codex", "codex-cli"],
  openclaw: ["openclaw", "@openclaw"],
  "deepseek-tui": ["deepseek-tui", "@deepseek"],
  qwen: ["qwen-code", "@qwen"],
  opencode: ["opencode", "@opencode"],
  kilo: ["kilocode", "kilo-code"],
  droid: ["droid", "factory-droid", "@factory/cli"],
  cline: ["cline", "claude-dev"],
  roo: ["roo-cline", "roocode"],
  "grok-build": ["grok", "@xai-official/grok", "grok-build"],
  cowork: ["cowork"],
  jcode: ["jcode", "@1jehuang/jcode"],
  gemini: ["@google/gemini-cli", "gemini-cli"],
  aider: ["aider-chat", "aider"],
  crush: ["@charmland/crush", "charmbracelet/crush"],
  goose: ["block/goose", "goose-cli"],
  continue: ["@continuedev/cli", "continue.continue"],
  zed: ["zed-editor", "zed.dev"],
};

export const TOOL_MACOS_APPS: Record<string, string[]> = {
  claude: ["Claude.app"],
  codex: ["Codex.app"],
  cowork: ["Claude.app"],
};

export const TOOL_VSCODE_EXTENSIONS: Record<string, string[]> = {
  claude: ["anthropic.claude-code"],
  codex: ["openai.chatgpt"],
  cline: ["saoudrizwan.claude-dev"],
  roo: ["rooveterinaryinc.roo-cline"],
  kilo: ["kilocode.kilo-code"],
  opencode: ["sst-dev.opencode"],
  qwen: ["qwenlm.qwen-code-vscode-ide-companion"],
  continue: ["continue.continue"],
  droid: ["factory.factory-vscode-extension"],
};

export const IDE_EXTENSION_ROOTS = [
  ".vscode/extensions",
  ".vscode-insiders/extensions",
  ".vscode-oss/extensions",
  ".vscode-server/extensions",
  ".vscode-server-insiders/extensions",
  ".cursor/extensions",
  ".cursor-server/extensions",
  ".windsurf/extensions",
  ".windsurf-server/extensions",
];

export const TOOL_EXTRA_BIN_DIRS = [
  ".local/bin",
  ".bun/bin",
  ".npm-global/bin",
  ".cargo/bin",
  ".volta/bin",
  ".yarn/bin",
  ".local/share/pnpm",
  ".opencode/bin",
  ".factory/bin",
  ".claude/local",
];

export const TOOL_HOME_MARKERS: Record<string, string[]> = {
  claude: [".claude"],
  codex: [".codex"],
  openclaw: [".openclaw"],
  "deepseek-tui": [".deepseek", ".codewhale"],
  qwen: [".qwen"],
  opencode: [".config/opencode", ".opencode"],
  kilo: [".config/kilo", ".kilo"],
  droid: [".factory", ".droid"],
  cline: [".cline"],
  roo: [".roo"],
  "grok-build": [".grok"],
  cowork: [".config/Claude", "Library/Application Support/Claude", "AppData/Roaming/Claude"],
  jcode: [".jcode"],
  gemini: [".gemini"],
  crush: [".config/crush"],
  goose: [".config/goose"],
  continue: [".continue"],
  zed: [".config/zed"],
};

export const TOOL_LINUX_PACKAGE_DIRS: string[] = [
  ".local/share/flatpak/exports/bin",
  "snap/bin",
];

export const TOOL_LINUX_SNAP_NAMES: Record<string, string[]> = {
  claude: ["claude", "claude-code"],
  codex: ["codex"],
};

export const TOOL_HOME_ENV_DIRS: Record<string, string[]> = {
  claude: ["CLAUDE_CONFIG_DIR"],
  codex: ["CODEX_HOME"],
  cline: ["CLINE_DIR", "CLINE_DATA_DIR"],
  gemini: ["GEMINI_CLI_HOME"],
  crush: ["CRUSH_GLOBAL_CONFIG"],
};

export const TOOL_XDG_CONFIG_DIRS: Record<string, string> = {
  opencode: "opencode",
  kilo: "kilo",
  crush: "crush",
  goose: "goose",
  zed: "zed",
};
