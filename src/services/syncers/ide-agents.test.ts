import { describe, expect, test } from "bun:test";
import { spawnSync } from "child_process";
import fs from "fs/promises";
import os from "os";
import path from "path";

const SYNCER_DIR = import.meta.dir;
const KEY = "sk-stali-test-key-0123456789012345678901234567890";

function run(home: string, body: string) {
  const env: Record<string, string | undefined> = { ...process.env, HOME: home, USERPROFILE: home };
  delete env.XDG_CONFIG_HOME;
  delete env.CLINE_DIR;
  delete env.CLINE_DATA_DIR;
  const r = spawnSync("bun", ["-e", `const m = await import("./index.ts"); ${body}`], {
    cwd: SYNCER_DIR,
    encoding: "utf8",
    timeout: 20000,
    env,
  });
  return JSON.parse(r.stdout.trim().split("\n").pop() || "null");
}

async function withHome(fn: (home: string) => Promise<void>) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "stali-ide-"));
  try {
    await fn(home);
  } finally {
    await fs.rm(home, { recursive: true, force: true });
  }
}

const sync = (tool: string, model = "") =>
  `console.log(JSON.stringify(await m.syncTool(${JSON.stringify(tool)}, ${JSON.stringify(KEY)}, ${JSON.stringify(model)})));`;
const status = (tool: string) =>
  `console.log(JSON.stringify(await m.getToolSyncStatus(${JSON.stringify(tool)})));`;

describe("cline", () => {
  test("ghi providers.json, giữ provider khác, status đúng", async () => {
    await withHome(async (home) => {
      const file = path.join(home, ".cline", "data", "settings", "providers.json");
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(
        file,
        JSON.stringify({
          version: 1,
          lastUsedProvider: "openai",
          modes: {},
          providers: { openai: { settings: { provider: "openai", apiKey: "keep" }, updatedAt: "2026-01-01T00:00:00.000Z", tokenSource: "manual" } },
        })
      );
      const r = run(home, sync("cline", "claude-fable-5"));
      expect(r.success).toBe(true);
      expect(r.configPath).toBe(file);
      const out = JSON.parse(await fs.readFile(file, "utf8"));
      expect(out.providers.openai.settings.apiKey).toBe("keep");
      expect(out.lastUsedProvider).toBe("anthropic");
      expect(out.providers.anthropic.settings).toMatchObject({
        provider: "anthropic",
        apiKey: KEY,
        baseUrl: "https://api.stali.vn",
        model: "claude-fable-5",
      });
      expect(Number.isNaN(Date.parse(out.providers.anthropic.updatedAt))).toBe(false);
      expect(run(home, status("cline"))).toMatchObject({ configured: true, apiKeyPresent: true, model: "claude-fable-5" });
    });
  });

  test("file hỏng thì không ghi đè", async () => {
    await withHome(async (home) => {
      const file = path.join(home, ".cline", "data", "settings", "providers.json");
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, "{ broken");
      expect(run(home, sync("cline")).success).toBe(false);
      expect(await fs.readFile(file, "utf8")).toBe("{ broken");
    });
  });
});

describe("roo", () => {
  test("ghi file import và đặt autoImportSettingsPath, giữ settings.json của người dùng", async () => {
    await withHome(async (home) => {
      const userDir = path.join(home, ".config", "Code", "User");
      await fs.mkdir(userDir, { recursive: true });
      await fs.writeFile(path.join(userDir, "settings.json"), `{\n  // của tôi\n  "editor.fontSize": 14\n}\n`);
      const r = run(home, sync("roo", "claude-fable-5"));
      expect(r.success).toBe(true);
      const imp = path.join(home, ".roo", "stali-roo-settings.json");
      expect(r.configPath).toBe(imp);
      const out = JSON.parse(await fs.readFile(imp, "utf8"));
      expect(out.providerProfiles.currentApiConfigName).toBe("stali");
      expect(out.providerProfiles.apiConfigs.stali).toMatchObject({
        apiProvider: "anthropic",
        apiKey: KEY,
        anthropicBaseUrl: "https://api.stali.vn",
        apiModelId: "claude-fable-5",
      });
      const settings = await fs.readFile(path.join(userDir, "settings.json"), "utf8");
      expect(settings).toContain("// của tôi");
      expect(settings).toContain(`"roo-cline.autoImportSettingsPath": ${JSON.stringify(imp)}`);
      expect(run(home, status("roo"))).toMatchObject({ configured: true, apiKeyPresent: true });
    });
  });

  test("tôn trọng pointer sẵn có của người dùng", async () => {
    await withHome(async (home) => {
      const userDir = path.join(home, ".config", "Code", "User");
      await fs.mkdir(userDir, { recursive: true });
      const mine = path.join(home, "my-roo.json");
      await fs.writeFile(path.join(userDir, "settings.json"), JSON.stringify({ "roo-cline.autoImportSettingsPath": mine }));
      await fs.writeFile(
        mine,
        JSON.stringify({
          providerProfiles: { currentApiConfigName: "x", apiConfigs: { x: { id: "1", apiProvider: "openai" } } },
          globalSettings: { mode: "code" },
        })
      );
      const r = run(home, sync("roo"));
      expect(r.configPath).toBe(mine);
      const out = JSON.parse(await fs.readFile(mine, "utf8"));
      expect(out.providerProfiles.apiConfigs.x.apiProvider).toBe("openai");
      expect(out.providerProfiles.apiConfigs.stali.apiKey).toBe(KEY);
      expect(out.globalSettings.mode).toBe("code");
    });
  });
});

describe("kilo", () => {
  test("ghi kilo.jsonc nếu đã có, giữ chú thích, model stali/<id>", async () => {
    await withHome(async (home) => {
      const dir = path.join(home, ".config", "kilo");
      await fs.mkdir(dir, { recursive: true });
      const file = path.join(dir, "kilo.jsonc");
      await fs.writeFile(file, `{\n  // của tôi\n  "theme": "dark"\n}\n`);
      const r = run(home, sync("kilo", "claude-fable-5"));
      expect(r.configPath).toBe(file);
      const text = await fs.readFile(file, "utf8");
      expect(text).toContain("// của tôi");
      expect(text).toContain('"model": "stali/claude-fable-5"');
      expect(text).toContain("https://api.stali.vn/v1");
      expect(run(home, status("kilo"))).toMatchObject({ configured: true, model: "claude-fable-5", apiKeyPresent: true });
    });
  });
});
