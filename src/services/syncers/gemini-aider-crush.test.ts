import { describe, expect, test } from "bun:test";
import { spawnSync } from "child_process";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { readAiderKeys, upsertAiderKeys } from "./aider";

const SYNCER_DIR = import.meta.dir;
const KEY = "sk-stali-test-key-0123456789012345678901234567890";

function bunEval(home: string, code: string, extraEnv: Record<string, string> = {}) {
  const p = spawnSync(process.execPath, ["-e", code], {
    cwd: SYNCER_DIR,
    encoding: "utf8",
    timeout: 30000,
    env: {
      HOME: home,
      USERPROFILE: home,
      STALI_HOME: path.join(home, ".stali"),
      PATH: path.join(home, "bin"),
      CODEX_HOME: "",
      CLAUDE_CONFIG_DIR: "",
      OPENCLAW_CONFIG_PATH: "",
      XDG_CONFIG_HOME: "",
      CRUSH_GLOBAL_CONFIG: "",
      AIDER_CONFIG_FILE: "",
      GEMINI_CLI_HOME: "",
      ...extraEnv,
    },
  });
  expect(p.status).toBe(0);
  return JSON.parse(p.stdout.trim().split("\n").pop()!);
}

function run(home: string, toolId: string, model = "", extraEnv: Record<string, string> = {}) {
  return bunEval(
    home,
    `
    const { syncTool, resetTool, getToolSyncStatus } = await import("./index.ts");
    const r = await syncTool(${JSON.stringify(toolId)}, ${JSON.stringify(KEY)}, ${JSON.stringify(model)});
    const s = await getToolSyncStatus(${JSON.stringify(toolId)});
    const reset = process.env.SKIP_RESET ? null : await resetTool(${JSON.stringify(toolId)});
    console.log(JSON.stringify({ r, s, reset }));
  `,
    extraEnv
  );
}

async function withHome<T>(fn: (home: string) => Promise<T>): Promise<T> {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "stali-gac-"));
  try {
    await fs.mkdir(path.join(home, "bin"), { recursive: true });
    return await fn(home);
  } finally {
    await fs.rm(home, { recursive: true, force: true });
  }
}

describe("aider", () => {
  test("upsert giữ khoá khác, thay trùng, bỏ khối nhiều dòng của khoá bị thay", () => {
    const text = "dark-mode: true\nmodel: >\n  old\n  more\nopenai-api-base: x\nopenai-api-base: y\n# note\nlist:\n  - a\n";
    const out = upsertAiderKeys(text, { model: "openai/m", "openai-api-base": "https://b", "openai-api-key": "k" });
    expect(out).toBe(
      'dark-mode: true\nmodel: "openai/m"\nopenai-api-base: "https://b"\n# note\nlist:\n  - a\nopenai-api-key: "k"\n'
    );
    expect(readAiderKeys(out)).toEqual({ model: "openai/m", "openai-api-base": "https://b", "openai-api-key": "k" });
  });

  test("ghi ~/.aider.conf.yml, status nhận diện, reset gỡ đúng khoá", async () => {
    await withHome(async (home) => {
      await fs.writeFile(path.join(home, ".aider.conf.yml"), "dark-mode: true\n");
      const { r, s, reset } = run(home, "aider", "claude-fable-5");
      expect(r.success).toBe(true);
      expect(r.configPath).toBe(path.join(home, ".aider.conf.yml"));
      expect(s).toEqual({
        configured: true,
        endpoint: "https://api.stali.vn/v1",
        model: "claude-fable-5",
        apiKeyPresent: true,
      });
      expect(reset.success).toBe(true);
      expect(await fs.readFile(path.join(home, ".aider.conf.yml"), "utf8")).toBe("dark-mode: true\n");
    });
  });

  test("AIDER_CONFIG_FILE đổi đường dẫn; reset không đụng cấu hình không phải Stali", async () => {
    await withHome(async (home) => {
      const custom = path.join(home, "x", "a.yml");
      const { r } = run(home, "aider", "", { AIDER_CONFIG_FILE: custom });
      expect(r.configPath).toBe(custom);
      const other = path.join(home, "other.yml");
      await fs.writeFile(other, "openai-api-base: https://example.com/v1\nmodel: gpt-4o\n");
      const { reset } = run(home, "aider", "", { AIDER_CONFIG_FILE: other });
      expect(reset.success).toBe(true);
    });
  });
});

describe("crush", () => {
  test("ghi crush.json giữ khoá khác, status nhận diện, reset gỡ provider", async () => {
    await withHome(async (home) => {
      const dir = path.join(home, ".config", "crush");
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(
        path.join(dir, "crush.json"),
        JSON.stringify({ options: { debug: true }, providers: { other: { api_key: "keep" } } })
      );
      const { r, s, reset } = run(home, "crush", "claude-fable-5");
      expect(r.success).toBe(true);
      expect(s).toEqual({
        configured: true,
        endpoint: "https://api.stali.vn/v1",
        model: "claude-fable-5",
        apiKeyPresent: true,
      });
      expect(reset.success).toBe(true);
      const after = JSON.parse(await fs.readFile(path.join(dir, "crush.json"), "utf8"));
      expect(after.options).toEqual({ debug: true });
      expect(after.providers).toEqual({ other: { api_key: "keep" } });
      expect(after.models).toEqual({});
    });
  });

  test("ghi đúng schema; CRUSH_GLOBAL_CONFIG và XDG_CONFIG_HOME đổi thư mục", async () => {
    await withHome(async (home) => {
      const g = path.join(home, "g");
      const a = run(home, "crush", "", { CRUSH_GLOBAL_CONFIG: g, SKIP_RESET: "1" });
      expect(a.r.configPath).toBe(path.join(g, "crush.json"));
      const cfg = JSON.parse(await fs.readFile(path.join(g, "crush.json"), "utf8"));
      expect(cfg.providers.stali).toMatchObject({
        type: "openai-compat",
        base_url: "https://api.stali.vn/v1",
        api_key: KEY,
      });
      expect(cfg.providers.stali.models[0].id).toBe("claude-fable-5");
      expect(cfg.models.large).toEqual({ provider: "stali", model: "claude-fable-5" });
      const x = path.join(home, "xdg");
      const b = run(home, "crush", "", { XDG_CONFIG_HOME: x });
      expect(b.r.configPath).toBe(path.join(x, "crush", "crush.json"));
    });
  });

  test("crush.json hỏng thì không ghi đè", async () => {
    await withHome(async (home) => {
      const file = path.join(home, ".config", "crush", "crush.json");
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, "{ not json");
      const { r } = run(home, "crush");
      expect(r.success).toBe(false);
      expect(await fs.readFile(file, "utf8")).toBe("{ not json");
    });
  });
});

describe("gemini", () => {
  test("cần thao tác tay, không ghi file nào", async () => {
    await withHome(async (home) => {
      const { r, s } = run(home, "gemini");
      expect(r.success).toBe(false);
      expect(r.error).toBe("MANUAL_ACTION_REQUIRED");
      expect(s).toEqual({ configured: false });
      await expect(fs.access(path.join(home, ".gemini"))).rejects.toThrow();
    });
  });
});

describe("tự dò và tự nối", () => {
  test("tool cài sẵn được dò; gemini ở trạng thái manual, aider/crush pending rồi connected", async () => {
    await withHome(async (home) => {
      for (const name of ["gemini", "aider", "crush"]) {
        await fs.writeFile(path.join(home, "bin", name), "#!/bin/sh\n", { mode: 0o755 });
      }
      const out = bunEval(
        home,
        `
        const { discoverInstalledTools } = await import("../tool-discovery.ts");
        const { runGatewayAuto } = await import("../gateway-install.ts");
        const pick = (l) => Object.fromEntries(l.filter((e) => ["gemini","aider","crush"].includes(e.toolId)).map((e) => [e.toolId, e.state]));
        const before = pick(await discoverInstalledTools());
        await runGatewayAuto({ apiKey: ${JSON.stringify(KEY)}, prefetchedValidation: { valid: true, defaultModel: "claude-fable-5", models: [] }, silent: true });
        const after = pick(await discoverInstalledTools());
        console.log(JSON.stringify({ before, after }));
      `
      );
      expect(out.before).toEqual({ gemini: "manual", aider: "pending", crush: "pending" });
      expect(out.after).toEqual({ gemini: "manual", aider: "connected", crush: "connected" });
      await expect(fs.access(path.join(home, ".gemini"))).rejects.toThrow();
    });
  });
});
