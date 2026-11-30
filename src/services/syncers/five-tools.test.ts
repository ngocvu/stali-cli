import { describe, expect, test } from "bun:test";
import { spawnSync } from "child_process";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { parseTOML } from "confbox";

const SYNCER_DIR = import.meta.dir;
const KEY = "sk-stali-test-key-0123456789012345678901234567890";

function run(home: string, toolId: string, model = "", extraEnv: Record<string, string> = {}) {
  const code = `
    const { syncTool, getToolSyncStatus } = await import("./index.ts");
    const r = await syncTool(${JSON.stringify(toolId)}, ${JSON.stringify(KEY)}, ${JSON.stringify(model)});
    const s = await getToolSyncStatus(${JSON.stringify(toolId)});
    console.log(JSON.stringify({ r, s }));
  `;
  const p = spawnSync("bun", ["-e", code], {
    cwd: SYNCER_DIR,
    encoding: "utf8",
    timeout: 20000,
    env: {
      ...process.env,
      HOME: home,
      USERPROFILE: home,
      CODEX_HOME: "",
      CLAUDE_CONFIG_DIR: "",
      OPENCLAW_CONFIG_PATH: "",
      ...extraEnv,
    },
  });
  expect(p.status).toBe(0);
  return JSON.parse(p.stdout.trim().split("\n").pop()!);
}

async function withHome<T>(fn: (home: string) => Promise<T>): Promise<T> {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "stali-five-"));
  try {
    return await fn(home);
  } finally {
    await fs.rm(home, { recursive: true, force: true });
  }
}

describe("claude", () => {
  test("onboarding vào ~/.claude.json, settings.json không chứa; status nhận diện", async () => {
    await withHome(async (home) => {
      await fs.writeFile(path.join(home, ".claude.json"), JSON.stringify({ projects: { a: 1 } }));
      const { r, s } = run(home, "claude", "claude-fable-5");
      expect(r.success).toBe(true);
      const settings = JSON.parse(await fs.readFile(path.join(home, ".claude", "settings.json"), "utf8"));
      expect(settings.hasCompletedOnboarding).toBeUndefined();
      expect(settings.env.ANTHROPIC_BASE_URL).toBe("https://api.stali.vn");
      expect(settings.env.ANTHROPIC_AUTH_TOKEN).toBe(KEY);
      const state = JSON.parse(await fs.readFile(path.join(home, ".claude.json"), "utf8"));
      expect(state.hasCompletedOnboarding).toBe(true);
      expect(state.projects).toEqual({ a: 1 });
      expect(s.configured).toBe(true);
    });
  });

  test("CLAUDE_CONFIG_DIR đổi thư mục settings", async () => {
    await withHome(async (home) => {
      const dir = path.join(home, "cc");
      const { r } = run(home, "claude", "", { CLAUDE_CONFIG_DIR: dir });
      expect(r.configPath).toBe(path.join(dir, "settings.json"));
      const state = JSON.parse(await fs.readFile(path.join(dir, ".claude.json"), "utf8"));
      expect(state.hasCompletedOnboarding).toBe(true);
    });
  });
});

describe("codex", () => {
  test("requires_openai_auth + agents.default_subagent_model, giữ cấu hình khác, bỏ agents.subagent cũ", async () => {
    await withHome(async (home) => {
      await fs.mkdir(path.join(home, ".codex"), { recursive: true });
      await fs.writeFile(
        path.join(home, ".codex", "config.toml"),
        'approval_policy = "never"\n[agents.subagent]\nmodel = "x"\n[agents.reviewer]\ndescription = "d"\n'
      );
      const { r, s } = run(home, "codex", "req/gpt-5.6-sol");
      expect(r.success).toBe(true);
      const cfg: any = parseTOML(await fs.readFile(path.join(home, ".codex", "config.toml"), "utf8"));
      expect(cfg.approval_policy).toBe("never");
      expect(cfg.model_provider).toBe("stali");
      expect(cfg.model_providers.stali.requires_openai_auth).toBe(true);
      expect(cfg.model_providers.stali.wire_api).toBe("responses");
      expect(cfg.model_providers.stali.base_url).toBe("https://api.stali.vn/v1");
      expect(cfg.agents.default_subagent_model).toBe("req/gpt-5.6-sol");
      expect(cfg.agents.subagent).toBeUndefined();
      expect(cfg.agents.reviewer.description).toBe("d");
      const auth = JSON.parse(await fs.readFile(path.join(home, ".codex", "auth.json"), "utf8"));
      expect(auth.OPENAI_API_KEY).toBe(KEY);
      expect(s.configured).toBe(true);
      expect(s.apiKeyPresent).toBe(true);
    });
  });

  test("CODEX_HOME được tôn trọng", async () => {
    await withHome(async (home) => {
      const dir = path.join(home, "ch");
      await fs.mkdir(dir);
      const { r } = run(home, "codex", "", { CODEX_HOME: dir });
      expect(r.configPath).toBe(path.join(dir, "config.toml"));
      await fs.access(path.join(dir, "auth.json"));
    });
  });
});

describe("openclaw", () => {
  test("status nhận diện cấu hình đúng", async () => {
    await withHome(async (home) => {
      const { r, s } = run(home, "openclaw", "claude-fable-5");
      expect(r.configPath).toBe(path.join(home, ".openclaw", "openclaw.json"));
      expect(s.configured).toBe(true);
      expect(s.model).toBe("claude-fable-5");
      expect(s.apiKeyPresent).toBe(true);
    });
  });
});

describe("qwen", () => {
  test("ghi modelProviders.openai + env, giữ model của người dùng, status nhận diện", async () => {
    await withHome(async (home) => {
      await fs.mkdir(path.join(home, ".qwen"), { recursive: true });
      await fs.writeFile(
        path.join(home, ".qwen", "settings.json"),
        JSON.stringify({
          theme: "x",
          env: { OTHER: "1" },
          modelProviders: { openai: [{ id: "mine", envKey: "MINE_KEY", baseUrl: "https://m/v1" }] },
          providerProtocol: { stali: "openai" },
          security: { auth: { apiKey: "sk-stali-old", baseUrl: "https://api.stali.vn/v1" } },
        })
      );
      const { r, s } = run(home, "qwen", "stali/qwen3-codex");
      expect(r.success).toBe(true);
      const cfg = JSON.parse(await fs.readFile(path.join(home, ".qwen", "settings.json"), "utf8"));
      expect(cfg.theme).toBe("x");
      expect(cfg.env).toEqual({ OTHER: "1", STALI_API_KEY: KEY });
      expect(cfg.modelProviders.openai).toEqual([
        { id: "mine", envKey: "MINE_KEY", baseUrl: "https://m/v1" },
        { id: "stali/qwen3-codex", name: "stali/qwen3-codex", envKey: "STALI_API_KEY", baseUrl: "https://api.stali.vn/v1" },
      ]);
      expect(cfg.security.auth).toEqual({ selectedType: "openai" });
      expect(cfg.providerProtocol.stali).toBeUndefined();
      expect(cfg.model.name).toBe("stali/qwen3-codex");
      expect(s.configured).toBe(true);
      expect(s.apiKeyPresent).toBe(true);
      expect(s.endpoint).toBe("https://api.stali.vn/v1");
    });
  });

  test("chạy lại không nhân đôi entry", async () => {
    await withHome(async (home) => {
      run(home, "qwen", "a");
      run(home, "qwen", "b");
      const cfg = JSON.parse(await fs.readFile(path.join(home, ".qwen", "settings.json"), "utf8"));
      expect(cfg.modelProviders.openai.map((m: any) => m.id)).toEqual(["b"]);
    });
  });
});

describe("deepseek-tui", () => {
  test("ghi TOML đúng schema, giữ khoá khác, status nhận diện", async () => {
    await withHome(async (home) => {
      await fs.mkdir(path.join(home, ".deepseek"), { recursive: true });
      await fs.writeFile(
        path.join(home, ".deepseek", "config.toml"),
        'approval_mode = "suggest"\n[providers.deepseek]\napi_key = "keep"\n'
      );
      const { r, s } = run(home, "deepseek-tui", "deepseek-v4-flash");
      expect(r.success).toBe(true);
      const cfg: any = parseTOML(await fs.readFile(path.join(home, ".deepseek", "config.toml"), "utf8"));
      expect(cfg.approval_mode).toBe("suggest");
      expect(cfg.providers.deepseek.api_key).toBe("keep");
      expect(cfg.provider).toBe("openai");
      expect(cfg.default_text_model).toBe("deepseek-v4-flash");
      expect(cfg.providers.openai).toEqual({ api_key: KEY, base_url: "https://api.stali.vn/v1" });
      expect(s.configured).toBe(true);
      expect(s.apiKeyPresent).toBe(true);
    });
  });

  test("ưu tiên ~/.codewhale/config.toml khi đã tồn tại", async () => {
    await withHome(async (home) => {
      await fs.mkdir(path.join(home, ".codewhale"), { recursive: true });
      await fs.writeFile(path.join(home, ".codewhale", "config.toml"), "");
      const { r } = run(home, "deepseek-tui");
      expect(r.configPath).toBe(path.join(home, ".codewhale", "config.toml"));
    });
  });
});
