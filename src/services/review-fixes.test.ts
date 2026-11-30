import { describe, expect, test } from "bun:test";
import { spawnSync } from "child_process";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { isSafeInstallDir } from "./uninstall";
import { writeFileAtomic } from "../utils/file";
import { createTimestampBackup, listBackupsForFile } from "../utils/backup";
import { resolveStaliUrls, isStaliLikeUrl } from "../utils/stali-urls";
import { parseSha256Sums } from "./checksum-verify";

const SRC = path.resolve(import.meta.dir, "..");

async function tmp() {
  return fs.mkdtemp(path.join(os.tmpdir(), "stali-rf-"));
}

function bunEval(home: string, code: string) {
  const p = spawnSync(process.execPath, ["-e", code], {
    cwd: path.join(SRC, "services", "syncers"),
    encoding: "utf8",
    timeout: 30000,
    env: {
      HOME: home,
      USERPROFILE: home,
      STALI_HOME: path.join(home, ".stali"),
      PATH: path.join(home, "bin"),
      CODEX_HOME: "",
      AIDER_CONFIG_FILE: "",
      XDG_CONFIG_HOME: "",
    },
  });
  return { status: p.status, out: p.stdout.trim().split("\n").pop() || "", err: p.stderr };
}

describe("uninstall safeguard", () => {
  test("từ chối HOME, root, tổ tiên HOME, thư mục lạ; chấp nhận stali-cli", async () => {
    const d = await tmp();
    expect(await isSafeInstallDir(os.homedir())).toBe(false);
    expect(await isSafeInstallDir("/")).toBe(false);
    expect(await isSafeInstallDir(path.dirname(os.homedir()))).toBe(false);
    expect(await isSafeInstallDir(d)).toBe(false);
    await fs.writeFile(path.join(d, "package.json"), JSON.stringify({ name: "other" }));
    expect(await isSafeInstallDir(d)).toBe(false);
    await fs.writeFile(path.join(d, "package.json"), JSON.stringify({ name: "stali-cli" }));
    expect(await isSafeInstallDir(d)).toBe(true);
    await fs.rm(d, { recursive: true, force: true });
  });
});

describe("file + backup permissions", () => {
  test("writeFileAtomic 0600 mặc định, giữ mode file cũ", async () => {
    const d = await tmp();
    const f = path.join(d, "a.json");
    await writeFileAtomic(f, "x");
    expect((await fs.stat(f)).mode & 0o777).toBe(0o600);
    await fs.chmod(f, 0o644);
    await writeFileAtomic(f, "y");
    expect((await fs.stat(f)).mode & 0o777).toBe(0o644);
    await fs.rm(d, { recursive: true, force: true });
  });

  test("backup 0600 và cùng giây không ghi đè", async () => {
    const d = await tmp();
    const f = path.join(d, "a.json");
    await fs.writeFile(f, "one");
    const b1 = await createTimestampBackup(f, { keep: 50 });
    await fs.writeFile(f, "two");
    const b2 = await createTimestampBackup(f, { keep: 50 });
    expect(b1).not.toBe(b2);
    expect(await fs.readFile(b1!, "utf8")).toBe("one");
    expect(await fs.readFile(b2!, "utf8")).toBe("two");
    expect((await fs.stat(b2!)).mode & 0o777).toBe(0o600);
    expect((await listBackupsForFile(f)).length).toBe(2);
    await fs.rm(d, { recursive: true, force: true });
  });
});

describe("codex reset", () => {
  const run = (home: string) =>
    bunEval(
      home,
      `const { resetCodexSettings } = await import("./codex.ts"); const r = await resetCodexSettings(); console.log(JSON.stringify(r));`
    );

  test("chỉ xoá key sk-stali-", async () => {
    const home = await tmp();
    await fs.mkdir(path.join(home, ".codex"), { recursive: true });
    const auth = path.join(home, ".codex", "auth.json");
    await fs.writeFile(
      path.join(home, ".codex", "config.toml"),
      'model = "m"\nmodel_provider = "stali"\n'
    );
    await fs.writeFile(auth, JSON.stringify({ OPENAI_API_KEY: "sk-stali-abc", auth_mode: "apikey" }));
    expect(JSON.parse(run(home).out).success).toBe(true);
    expect(JSON.parse(await fs.readFile(auth, "utf8"))).toEqual({});
    const cfg = await fs.readFile(path.join(home, ".codex", "config.toml"), "utf8");
    expect(cfg).not.toContain("model");

    await fs.writeFile(auth, JSON.stringify({ OPENAI_API_KEY: "sk-real", auth_mode: "apikey" }));
    run(home);
    expect(JSON.parse(await fs.readFile(auth, "utf8")).OPENAI_API_KEY).toBe("sk-real");
    await fs.rm(home, { recursive: true, force: true });
  });
});

describe("aider readText", () => {
  test("lỗi không phải ENOENT thì reset không ghi đè", async () => {
    const home = await tmp();
    await fs.mkdir(path.join(home, ".aider.conf.yml"));
    const r = bunEval(
      home,
      `const { resetAiderSettings } = await import("./aider.ts"); const r = await resetAiderSettings(); console.log(JSON.stringify(r));`
    );
    expect(JSON.parse(r.out).success).toBe(false);
    expect((await fs.stat(path.join(home, ".aider.conf.yml"))).isDirectory()).toBe(true);
    await fs.rm(home, { recursive: true, force: true });
  });
});

describe("isStaliLikeUrl hostname", () => {
  test("so khớp hostname chính xác", () => {
    expect(isStaliLikeUrl("https://api.stali.vn/v1")).toBe(true);
    expect(isStaliLikeUrl("https://evil.com/stali")).toBe(false);
    expect(isStaliLikeUrl("https://api.stali.vn.evil.com/v1")).toBe(false);
    expect(isStaliLikeUrl("https://mystali.example.com")).toBe(false);
    const urls = resolveStaliUrls("https://staging.example.com/v1");
    expect(isStaliLikeUrl("https://staging.example.com/v1/x", urls)).toBe(true);
    expect(isStaliLikeUrl("not a url")).toBe(false);
  });
});

describe("parseSha256Sums", () => {
  test("đọc dòng theo tên asset", () => {
    const h = "a".repeat(64);
    expect(parseSha256Sums(`${h}  stali-standalone-linux-x64\n`, "stali-standalone-linux-x64")).toBe(h);
    expect(parseSha256Sums(`${h}  other\n`, "stali-standalone-linux-x64")).toBeNull();
  });
});
