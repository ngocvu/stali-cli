import { describe, expect, test } from "bun:test";
import { spawnSync } from "child_process";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { hasIdeExtensionFromIndex, probeRunningProcessFromList } from "./tool-discovery";

const SERVICES_DIR = import.meta.dir;
const KEY = "sk-stali-test-key-0123456789012345678901234567890";

const PRELUDE = `
  import fs from "fs/promises";
  import path from "path";
  const home = process.env.HOME;
  const KEY = ${JSON.stringify(KEY)};
  const valid = { valid: true, defaultModel: "claude-fable-5", models: [] };
  const touch = async (rel, text = "") => {
    const file = path.join(home, rel);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, text);
  };
  const fakeBin = (name) => touch("bin/" + name, "#!/bin/sh\\n");
  const snapshot = async () => {
    const out = {};
    const walk = async (dir) => {
      for (const e of await fs.readdir(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) await walk(full);
        else {
          const st = await fs.stat(full);
          out[path.relative(home, full)] = st.mtimeMs + ":" + st.size;
        }
      }
    };
    await walk(home);
    return out;
  };
  const states = (entries) => Object.fromEntries(entries.filter((e) => e.state !== "absent").map((e) => [e.toolId, e.state]));
  const emit = (value) => console.log("@@" + JSON.stringify(value));
`;

async function inHome<T>(
  script: string,
  extraEnv: (home: string) => Record<string, string> = () => ({})
): Promise<{ result: T; home: string }> {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "stali-auto-"));
  try {
    await fs.mkdir(path.join(home, "bin"), { recursive: true });
    const p = spawnSync(process.execPath, ["-e", PRELUDE + script], {
      cwd: SERVICES_DIR,
      encoding: "utf8",
      timeout: 60000,
      env: {
        HOME: home,
        USERPROFILE: home,
        STALI_HOME: path.join(home, ".stali"),
        PATH: path.join(home, "bin"),
        CODEX_HOME: "",
        CLAUDE_CONFIG_DIR: "",
        OPENCLAW_CONFIG_PATH: "",
        XDG_CONFIG_HOME: "",
        NO_COLOR: "1",
        ...extraEnv(home),
      },
    });
    if (p.status !== 0) throw new Error(`${p.stderr}\n${p.stdout}`);
    const line = p.stdout.split("\n").reverse().find((l) => l.startsWith("@@"));
    return { result: JSON.parse(line!.slice(2)) as T, home };
  } finally {
    await fs.rm(home, { recursive: true, force: true });
  }
}

describe("phát hiện không báo nhầm", () => {
  test("process: 'roo' không khớp 'root', 'droid' không khớp 'android'", () => {
    const lines = ["root 1 /sbin/init", "/system/bin/com.google.android.gms", "/usr/bin/sshd -D"];
    expect(probeRunningProcessFromList(lines, "roo")).toBe(false);
    expect(probeRunningProcessFromList(lines, "droid")).toBe(false);
  });

  test("process: khớp đúng tên lệnh, bỏ qua chính tiến trình stali", () => {
    expect(probeRunningProcessFromList(["/usr/local/bin/droid --resume"], "droid")).toBe(true);
    const self = process.argv.slice(1).join(" ").toLowerCase();
    expect(probeRunningProcessFromList([`bun ${self}`.trim()], "cline")).toBe(false);
  });

  test("extension: khớp id đầy đủ, không khớp chuỗi con", () => {
    const index = new Set(["adelphes.android-dev-ext-1.0.0", "saoudrizwan.claude-dev-3.0.0"]);
    expect(hasIdeExtensionFromIndex(index, ["factory.factory-vscode-extension"])).toBe(false);
    expect(hasIdeExtensionFromIndex(index, ["droid"])).toBe(false);
    expect(hasIdeExtensionFromIndex(index, ["saoudrizwan.claude-dev"])).toBe(true);
  });
});

describe("quét 13 tool trong HOME tạm", () => {
  test("phân loại đúng và không nhầm VS Code thành Cline/Roo/Droid", async () => {
    const { result } = await inHome<Record<string, string>>(
      `
      await fakeBin("claude");
      await fakeBin("code");
      await fakeBin("kilo");
      await fakeBin("opencode");
      await touch(".vscode/extensions/adelphes.android-dev-ext-1.0.0/package.json", "{}");
      await touch(".vscode/extensions/rooveterinaryinc.roo-cline-3.1.0/package.json", "{}");
      await touch(".cursor/extensions/saoudrizwan.claude-dev-3.0.0/package.json", "{}");
      await touch(".vscode-server/extensions/kilocode.kilo-code-1.0.0/package.json", "{}");
      await touch("custom-codex/config.toml", "");
      await touch("oc/openclaw.json", "{}");
      await touch(".codewhale/config.toml", "");
      await touch(".qwen/settings.json", "{ not json");
      await touch(".config/Claude/state", "1");
      const { discoverInstalledTools } = await import("./tool-discovery");
      const { syncTool } = await import("./syncers");
      await syncTool("opencode", KEY, "gpt-5.6-sol");
      emit(states(await discoverInstalledTools()));
      `,
      (home) => ({
        CODEX_HOME: path.join(home, "custom-codex"),
        OPENCLAW_CONFIG_PATH: path.join(home, "oc", "openclaw.json"),
      })
    );
    expect(result).toEqual({
      claude: "pending",
      codex: "pending",
      openclaw: "pending",
      "deepseek-tui": "pending",
      qwen: "broken",
      opencode: "connected",
      kilo: "pending",
      cline: "pending",
      roo: "pending",
      cowork: "manual",
    });
  });

  test("tool đã trỏ Stali nhưng thiếu key được xếp 'hỏng' rồi sửa được", async () => {
    const { result } = await inHome<{ before: string; after: string }>(
      `
      await fakeBin("opencode");
      await touch(".config/opencode/opencode.json", JSON.stringify({
        provider: { stali: { options: { baseURL: "https://api.stali.vn/v1" } } },
        model: "stali/gpt-5.6-sol",
      }));
      const { discoverInstalledTools } = await import("./tool-discovery");
      const { runGatewayAuto } = await import("./gateway-install");
      const before = states(await discoverInstalledTools()).opencode;
      await runGatewayAuto({ apiKey: KEY, prefetchedValidation: valid, silent: true });
      const after = states(await discoverInstalledTools()).opencode;
      emit({ before, after });
      `
    );
    expect(result).toEqual({ before: "broken", after: "connected" });
  });
});

describe("luồng tự động nối", () => {
  const SCENARIO = `
    await fakeBin("claude");
    await fakeBin("opencode");
    await fakeBin("qwen");
    await touch(".config/Claude/state", "1");
    const { runGatewayAuto } = await import("./gateway-install");
    const auto = (extra = {}) => runGatewayAuto({ apiKey: KEY, prefetchedValidation: valid, silent: true, ...extra });
  `;

  test("dry-run không ghi gì", async () => {
    const { result } = await inHome<{ same: boolean; targets: string[] }>(
      `${SCENARIO}
      const before = await snapshot();
      const r = await auto({ dryRun: true });
      emit({ same: JSON.stringify(before) === JSON.stringify(await snapshot()), targets: r.plan.targets });
      `
    );
    expect(result.same).toBe(true);
    expect(result.targets.sort()).toEqual(["claude", "opencode", "qwen"]);
  });

  test("dry-run không cần key", async () => {
    const { result } = await inHome<{ same: boolean; targets: string[] }>(
      `${SCENARIO}
      const before = await snapshot();
      const r = await runGatewayAuto({ apiKey: "", dryRun: true, silent: true });
      emit({ same: JSON.stringify(before) === JSON.stringify(await snapshot()), targets: r.install.targets });
      `
    );
    expect(result.same).toBe(true);
    expect(result.targets.length).toBe(3);
  });

  test("--only và --skip lọc đúng, tool thủ công không bao giờ bị ghi", async () => {
    const { result } = await inHome<{
      only: string[];
      skip: string[];
      hasClaude: boolean;
      hasOpencode: boolean;
      cowork: boolean;
    }>(
      `${SCENARIO}
      const only = await auto({ only: ["claude"] });
      const skip = await auto({ skip: ["claude", "qwen"] });
      const exists = (rel) => fs.access(path.join(home, rel)).then(() => true, () => false);
      emit({
        only: only.plan.targets,
        skip: skip.plan.targets,
        hasClaude: await exists(".claude/settings.json"),
        hasOpencode: await exists(".config/opencode/opencode.json"),
        cowork: await exists(".cowork"),
      });
      `
    );
    expect(result.only).toEqual(["claude"]);
    expect(result.skip).toEqual(["opencode"]);
    expect(result.hasClaude).toBe(true);
    expect(result.hasOpencode).toBe(true);
    expect(result.cowork).toBe(false);
  });

  test("chạy lần hai không ghi lại file nào (idempotent) và xác minh đủ", async () => {
    const { result } = await inHome<{
      firstOk: boolean;
      verify: Array<{ toolId: string; before: string; after: string; ok: boolean }>;
      secondTargets: string[];
      secondInstall: boolean;
      same: boolean;
    }>(
      `${SCENARIO}
      const first = await auto();
      const snap = await snapshot();
      const second = await auto();
      emit({
        firstOk: first.install.allOk,
        verify: first.verify,
        secondTargets: second.plan.targets,
        secondInstall: Boolean(second.install),
        same: JSON.stringify(snap) === JSON.stringify(await snapshot()),
      });
      `
    );
    expect(result.firstOk).toBe(true);
    expect(result.verify.map((v) => v.toolId).sort()).toEqual(["claude", "opencode", "qwen"]);
    expect(result.verify.every((v) => v.before === "pending" && v.after === "connected" && v.ok)).toBe(true);
    expect(result.secondTargets).toEqual([]);
    expect(result.secondInstall).toBe(false);
    expect(result.same).toBe(true);
  });

  test("file cấu hình hỏng định dạng không bị ghi đè, báo thất bại rõ ràng", async () => {
    const { result } = await inHome<{ ok: boolean; kept: string; verifyOk: boolean }>(
      `
      await fakeBin("qwen");
      await touch(".qwen/settings.json", "{ not json");
      const { runGatewayAuto } = await import("./gateway-install");
      const r = await runGatewayAuto({ apiKey: KEY, prefetchedValidation: valid, silent: true });
      emit({
        ok: r.install.allOk,
        kept: await fs.readFile(path.join(home, ".qwen/settings.json"), "utf8"),
        verifyOk: r.verify[0].ok,
      });
      `
    );
    expect(result).toEqual({ ok: false, kept: "{ not json", verifyOk: false });
  });

  test("tên tool sai trong --only bị bỏ qua, không nối gì", async () => {
    const { result } = await inHome<{ targets: string[]; unknown: string[] }>(
      `${SCENARIO}
      const r = await auto({ only: ["khong-co"], dryRun: true });
      emit({ targets: r.plan.targets, unknown: r.plan.unknown });
      `
    );
    expect(result.targets).toEqual([]);
    expect(result.unknown).toEqual(["khong-co"]);
  });
});

describe("cowork cần thao tác tay", () => {
  test("không ghi file ~/.cowork, trả hướng dẫn base URL không có /v1", async () => {
    const { result } = await inHome<{ success: boolean; error: string; message: string; wrote: boolean }>(
      `
      const { syncTool } = await import("./syncers");
      const r = await syncTool("cowork", KEY, "gpt-5.6-sol");
      const wrote = await fs.access(path.join(home, ".cowork")).then(() => true, () => false);
      emit({ success: r.success, error: r.error, message: r.message, wrote });
      `
    );
    expect(result.success).toBe(false);
    expect(result.error).toBe("MANUAL_ACTION_REQUIRED");
    expect(result.wrote).toBe(false);
    expect(result.message).toContain("https://api.stali.vn   (KHÔNG thêm /v1)");
    expect(result.message).toContain("Anthropic");
  });
});

describe("plugin-sync đi qua syncer đúng cho tool có sẵn", () => {
  test("plugin id 'opencode' ghi ~/.config/opencode/opencode.json đúng schema", async () => {
    const { result } = await inHome<{ success: boolean; file: Record<string, any>; legacy: boolean }>(
      `
      const { syncPluginEntry } = await import("./plugin-sync");
      const r = await syncPluginEntry(
        { id: "opencode", name: "OpenCode", configFile: "~/.opencode/legacy.json", protocol: "openai", patchStyle: "opencode" },
        KEY,
        "gpt-5.6-sol"
      );
      const file = JSON.parse(await fs.readFile(path.join(home, ".config/opencode/opencode.json"), "utf8"));
      const legacy = await fs.access(path.join(home, ".opencode")).then(() => true, () => false);
      emit({ success: r.success, file, legacy });
      `
    );
    expect(result.success).toBe(true);
    expect(result.file.model).toBe("stali/gpt-5.6-sol");
    expect(result.file.defaultProvider).toBeUndefined();
    expect(result.file.provider.stali.options.baseURL).toBe("https://api.stali.vn/v1");
    expect(result.legacy).toBe(false);
  });
});

