import { execFile, spawnSync } from "child_process";

type PsResult = { status: number | null; stdout: string };

function execAsync(cmd: string, args: string[], timeout: number): Promise<PsResult> {
  return new Promise((resolve) => {
    execFile(cmd, args, { encoding: "utf8", timeout, maxBuffer: 32 * 1024 * 1024 }, (err, stdout) => {
      resolve({ status: err ? 1 : 0, stdout: stdout || "" });
    });
  });
}

function toLines(out: string): string[] {
  return out
    .split(/\r?\n/)
    .map((l) => l.trim().toLowerCase())
    .filter(Boolean);
}

export async function loadProcessLinesAsync(): Promise<string[]> {
  if (process.platform === "win32") return loadWindowsProcessLines();
  const r = await execAsync("ps", ["-ax", "-o", "args="], 8000);
  if (r.status === 0) return toLines(r.stdout);
  const fallback = await execAsync("ps", ["-A", "-o", "comm="], 5000);
  return fallback.status === 0 ? toLines(fallback.stdout) : [];
}

export function loadProcessLines(): string[] {
  if (process.platform === "win32") {
    return loadWindowsProcessLines();
  }
  const r = spawnSync("ps", ["-ax", "-o", "args="], { encoding: "utf8", timeout: 8000 });
  if (r.status !== 0) {
    const fallback = spawnSync("ps", ["-A", "-o", "comm="], { encoding: "utf8", timeout: 5000 });
    if (fallback.status !== 0) return [];
    return (fallback.stdout || "")
      .split(/\r?\n/)
      .map((l) => l.trim().toLowerCase())
      .filter(Boolean);
  }
  return (r.stdout || "")
    .split(/\r?\n/)
    .map((l) => l.trim().toLowerCase())
    .filter(Boolean);
}

function loadWindowsProcessLines(): string[] {
  const ps = spawnSync(
    "powershell",
    [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-Command",
      "Get-CimInstance Win32_Process | ForEach-Object { $_.CommandLine }",
    ],
    { encoding: "utf8", timeout: 10_000, windowsHide: true }
  );
  if (ps.status === 0 && (ps.stdout || "").trim()) {
    return (ps.stdout || "")
      .toLowerCase()
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
  }

  const wmic = spawnSync("wmic", ["process", "get", "commandline"], {
    encoding: "utf8",
    timeout: 10_000,
    windowsHide: true,
  });
  if (wmic.status === 0 && (wmic.stdout || "").trim()) {
    return (wmic.stdout || "")
      .toLowerCase()
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && l !== "commandline");
  }

  const tasklist = spawnSync("tasklist", ["/FO", "CSV", "/NH"], {
    encoding: "utf8",
    shell: true,
    windowsHide: true,
    timeout: 5000,
  });
  return (tasklist.stdout || "")
    .toLowerCase()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}
