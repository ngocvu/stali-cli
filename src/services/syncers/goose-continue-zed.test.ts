import { describe, expect, test } from "bun:test";
import { spawnSync } from "child_process";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { parseYAML } from "confbox";

const SYNCER_DIR = import.meta.dir;
const KEY = "sk-stali-test-key-0123456789012345678901234567890";

function run(home: string, toolId: string, action: "sync" | "reset" = "sync", model = "") {
  const code = `
    const { syncTool, resetTool, getToolSyncStatus } = await import("./index.ts");
    const r = ${action === "sync"
      ? `await syncTool(${JSON.stringify(toolId)}, ${JSON.stringify(KEY)}, ${JSON.stringify(model)})`
      : `await resetTool(${JSON.stringify(toolId)})`};
    const s = await getToolSyncStatus(${JSON.stringify(toolId)});
    console.log(JSON.stringify({ r, s }));
  `;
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
      STALI_API_KEY: "",
    },
  });
  expect(p.status).toBe(0);
  return JSON.parse(p.stdout.trim().split("\n").pop()!);
}

async function withHome<T>(fn: (home: string) => Promise<T>): Promise<T> {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "stali-gcz-"));
  try {
    return await fn(home);
  } finally {
    await fs.rm(home, { recursive: true, force: true });
  }
}

describe("goose", () => {
  test("ghi custom_providers/custom_stali.json, status nhận diện, reset gỡ file", async () => {
    await withHome(async (home) => {
      const { r, s } = run(home, "goose", "sync", "gpt-5.6-sol");
      expect(r.success).toBe(true);
      const file = path.join(home, ".config", "goose", "custom_providers", "custom_stali.json");
      const data = JSON.parse(await fs.readFile(file, "utf8"));
      expect(data.name).toBe("custom_stali");
      expect(data.engine).toBe("openai");
      expect(data.base_url).toBe("https://api.stali.vn/v1/chat/completions");
      expect(data.headers.Authorization).toBe(`Bearer ${KEY}`);
      expect(data.models[0].name).toBe("gpt-5.6-sol");
      expect(s.configured).toBe(true);
      expect(s.apiKeyPresent).toBe(true);
      const reset = run(home, "goose", "reset");
      expect(reset.r.success).toBe(true);
      await expect(fs.access(file)).rejects.toBeDefined();
    });
  });

  test("file hỏng: không ghi đè", async () => {
    await withHome(async (home) => {
      const dir = path.join(home, ".config", "goose", "custom_providers");
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, "custom_stali.json"), "{broken");
      const { r } = run(home, "goose");
      expect(r.success).toBe(false);
      expect(await fs.readFile(path.join(dir, "custom_stali.json"), "utf8")).toBe("{broken");
    });
  });
});

describe("continue", () => {
  test("giữ model của người dùng, thêm Stali, idempotent, reset chỉ gỡ Stali", async () => {
    await withHome(async (home) => {
      const file = path.join(home, ".continue", "config.yaml");
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(
        file,
        "name: Mine\nversion: 2.0.0\nschema: v1\nmodels:\n  - name: Local\n    provider: ollama\n    model: llama3\nrules:\n  - be nice\n"
      );
      run(home, "continue", "sync", "claude-fable-5");
      const { r, s } = run(home, "continue", "sync", "gpt-5.6-sol");
      expect(r.success).toBe(true);
      const data = parseYAML(await fs.readFile(file, "utf8")) as any;
      expect(data.name).toBe("Mine");
      expect(data.rules).toEqual(["be nice"]);
      expect(data.models.map((m: any) => m.name)).toEqual(["Stali", "Local"]);
      expect(data.models[0]).toMatchObject({
        provider: "openai",
        model: "gpt-5.6-sol",
        apiBase: "https://api.stali.vn/v1",
        apiKey: KEY,
      });
      expect(s.configured).toBe(true);
      expect(s.apiKeyPresent).toBe(true);
      run(home, "continue", "reset");
      const after = parseYAML(await fs.readFile(file, "utf8")) as any;
      expect(after.models.map((m: any) => m.name)).toEqual(["Local"]);
    });
  });

  test("file mới có name/version/schema; YAML hỏng không bị ghi đè", async () => {
    await withHome(async (home) => {
      const file = path.join(home, ".continue", "config.yaml");
      const { r } = run(home, "continue");
      expect(r.success).toBe(true);
      const data = parseYAML(await fs.readFile(file, "utf8")) as any;
      expect(data.schema).toBe("v1");
      await fs.writeFile(file, "models: [unclosed\n  - : :");
      const bad = run(home, "continue");
      expect(bad.r.success).toBe(false);
      expect(await fs.readFile(file, "utf8")).toBe("models: [unclosed\n  - : :");
    });
  });
});

describe("zed", () => {
  test("giữ comment JSONC, ghi openai_compatible + agent.default_model, báo thiếu khoá env", async () => {
    await withHome(async (home) => {
      const file = path.join(home, ".config", "zed", "settings.json");
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, '{\n  // giữ dòng này\n  "theme": "One Dark",\n}\n');
      const { r, s } = run(home, "zed", "sync", "claude-fable-5");
      expect(r.success).toBe(true);
      expect(r.message).toContain("STALI_API_KEY");
      const text = await fs.readFile(file, "utf8");
      expect(text).toContain("// giữ dòng này");
      expect(text).not.toContain(KEY);
      const cfg = (await import("jsonc-parser")).parse(text);
      expect(cfg.theme).toBe("One Dark");
      expect(cfg.language_models.openai_compatible.stali.api_url).toBe("https://api.stali.vn/v1");
      expect(cfg.language_models.openai_compatible.stali.available_models[0].name).toBe("claude-fable-5");
      expect(cfg.agent.default_model).toEqual({ provider: "stali", model: "claude-fable-5" });
      expect(s.configured).toBe(true);
      expect(s.apiKeyPresent).toBe(false);
      run(home, "zed", "reset");
      const back = (await import("jsonc-parser")).parse(await fs.readFile(file, "utf8"));
      expect(back.language_models?.openai_compatible?.stali).toBeUndefined();
      expect(back.theme).toBe("One Dark");
    });
  });
});
