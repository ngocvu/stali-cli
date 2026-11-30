import { access, readdir } from "fs/promises";
import os from "os";
import path from "path";
import { MANUAL_TOOL_IDS, SUPPORTED_TOOLS } from "../constants/tools";
import {
  TOOL_BINARY_NAMES,
  TOOL_EXTRA_BIN_DIRS,
  TOOL_HOME_ENV_DIRS,
  TOOL_HOME_MARKERS,
  TOOL_LINUX_PACKAGE_DIRS,
  TOOL_LINUX_SNAP_NAMES,
  TOOL_MACOS_APPS,
  TOOL_PROCESS_MARKERS,
  TOOL_VSCODE_EXTENSIONS,
  TOOL_XDG_CONFIG_DIRS,
} from "../constants/tool-binaries";
import { resolveHomePath } from "../utils/file";
import { resolveIdeExtensionRoots } from "../utils/ide-extension-roots";
import { getToolById } from "../utils/tool-utils";
import { resolveStaliUrls, type StaliResolvedUrls } from "../utils/stali-urls";
import type { ToolHealthStatus } from "./syncers";
import { resolveToolConfigPath } from "./syncers/paths";
import { loadStaliConfig } from "./config";
import { loadProcessLines, loadProcessLinesAsync } from "./process-lines";
import { classifyTool, type ToolState } from "./tool-state";

export type DiscoverySignal =
  | "binary"
  | "config"
  | "vscode"
  | "home"
  | "process"
  | "application"
  | "package";

export interface ToolDiscoveryEntry {
  toolId: string;
  toolName: string;
  installed: boolean;
  signals: Partial<Record<DiscoverySignal, boolean>>;
  configuredForStali: boolean;
  state?: ToolState;
  stateDetail?: string;
  binaryPath?: string;
  configPath: string;
}

export interface DiscoveryScanContext {
  ideEntries: Set<string>;
  processLines: string[];
  binaries: Map<string, string>;
  urls: StaliResolvedUrls;
  linuxPackageDirs?: Map<string, Promise<string[]>>;
}

export interface DiscoverInstalledToolsOptions {
  health?: ToolHealthStatus[];
  ctx?: DiscoveryScanContext;
}

const WINDOWS_EXECUTABLE_EXT = /\.(exe|cmd|bat|ps1)$/i;

async function buildBinaryIndex(): Promise<Map<string, string>> {
  const home = os.homedir();
  const dirs = [
    ...new Set([
      ...(process.env.PATH ?? "").split(path.delimiter),
      ...TOOL_EXTRA_BIN_DIRS.map((rel) => path.join(home, rel)),
    ].filter(Boolean)),
  ];
  const listings = await Promise.all(
    dirs.map(async (dir) => {
      try {
        return { dir, entries: await readdir(dir) };
      } catch {
        return { dir, entries: [] as string[] };
      }
    })
  );
  const index = new Map<string, string>();
  for (const { dir, entries } of listings) {
    for (const entry of entries) {
      const name = (process.platform === "win32" ? entry.replace(WINDOWS_EXECUTABLE_EXT, "") : entry).toLowerCase();
      if (!index.has(name)) index.set(name, path.join(dir, entry));
    }
  }
  return index;
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function dirHasEntries(dir: string): Promise<boolean> {
  try {
    const entries = await readdir(dir);
    return entries.length > 0;
  } catch {
    return false;
  }
}

export async function buildDiscoveryScanContext(): Promise<DiscoveryScanContext> {
  const ideEntries = new Set<string>();
  const [, binaries, config, processLines] = await Promise.all([
    Promise.all(
      resolveIdeExtensionRoots(os.homedir()).map(async (dir) => {
        try {
          for (const e of await readdir(dir)) ideEntries.add(e.toLowerCase());
        } catch {
          return;
        }
      })
    ),
    buildBinaryIndex(),
    loadStaliConfig(),
    loadProcessLinesAsync(),
  ]);
  return {
    ideEntries,
    processLines,
    binaries,
    urls: resolveStaliUrls(config?.baseUrl),
    linuxPackageDirs: new Map(),
  };
}

export function hasIdeExtensionFromIndex(index: Set<string>, markers: string[]): boolean {
  return markers.some((marker) => {
    const id = marker.toLowerCase();
    for (const entry of index) {
      if (entry === id || entry.startsWith(`${id}-`)) return true;
    }
    return false;
  });
}

const EXECUTABLE_SUFFIX = /\.(exe|cmd|bat|ps1|js|mjs|cjs)$/;

function lineMentions(line: string, needle: string): boolean {
  if (/[-/@.]/.test(needle)) return line.includes(needle);
  return line.split(/\s+/).some((token) => {
    const base = token.split(/[\\/]/).pop()!.replace(EXECUTABLE_SUFFIX, "");
    return base === needle;
  });
}

export function probeRunningProcessFromList(lines: string[], toolId: string): boolean {
  const self = process.argv.slice(1).join(" ").toLowerCase();
  const others = lines.filter((line) => !(self && line.endsWith(self)));
  const needles = [
    ...new Set([...(TOOL_BINARY_NAMES[toolId] || []), ...(TOOL_PROCESS_MARKERS[toolId] || [])]),
  ].map((n) => n.toLowerCase());
  return needles.some((needle) => others.some((line) => lineMentions(line, needle)));
}

async function probeLinuxPackages(toolId: string, ctx?: DiscoveryScanContext): Promise<boolean> {
  if (process.platform !== "linux") return false;
  const home = os.homedir();
  const binaryNames = TOOL_BINARY_NAMES[toolId] || [];
  const snapNames = TOOL_LINUX_SNAP_NAMES[toolId] || [];
  const names = [...new Set([...binaryNames, ...snapNames])].map((n) => n.toLowerCase());

  const cache = ctx?.linuxPackageDirs ?? new Map<string, Promise<string[]>>();
  const listings = await Promise.all(
    TOOL_LINUX_PACKAGE_DIRS.map((rel) => {
      const dir = rel.startsWith("/") ? rel : path.join(home, rel);
      let entries = cache.get(dir);
      if (!entries) {
        entries = readdir(dir).then(
          (list) => list.map((e) => e.toLowerCase()),
          () => [] as string[]
        );
        cache.set(dir, entries);
      }
      return entries;
    })
  );
  return listings.some((entries) => names.some((n) => entries.includes(n)));
}

async function probeMacosApplications(toolId: string): Promise<boolean> {
  if (process.platform !== "darwin") return false;
  const apps = TOOL_MACOS_APPS[toolId] || [];
  if (apps.length === 0) return false;
  const home = os.homedir();
  const roots = ["/Applications", path.join(home, "Applications")];
  for (const app of apps) {
    for (const root of roots) {
      if (await pathExists(path.join(root, app))) return true;
    }
  }
  return false;
}

export function probeRunningProcess(toolId: string): boolean {
  return probeRunningProcessFromList(loadProcessLines(), toolId);
}

function probeBinary(toolId: string, binaries: Map<string, string>): { found: boolean; path?: string } {
  for (const name of TOOL_BINARY_NAMES[toolId] || []) {
    const hit = binaries.get(name.toLowerCase());
    if (hit) return { found: true, path: hit };
  }
  return { found: false };
}

function homeMarkerDirs(toolId: string): string[] {
  const home = os.homedir();
  const dirs = (TOOL_HOME_MARKERS[toolId] || []).map((marker) => path.join(home, marker));
  for (const name of TOOL_HOME_ENV_DIRS[toolId] || []) {
    const value = process.env[name]?.trim();
    if (value) dirs.push(value);
  }
  const xdgName = TOOL_XDG_CONFIG_DIRS[toolId];
  const xdg = process.env.XDG_CONFIG_HOME?.trim();
  if (xdgName && xdg) dirs.push(path.join(xdg, xdgName));
  return dirs;
}

async function probeHomeMarkers(toolId: string): Promise<boolean> {
  const results = await Promise.all(homeMarkerDirs(toolId).map(dirHasEntries));
  return results.some(Boolean);
}

export async function discoverTool(
  toolId: string,
  health?: ToolHealthStatus,
  ctx?: DiscoveryScanContext
): Promise<ToolDiscoveryEntry> {
  const tool = getToolById(toolId);
  if (!tool) {
    return {
      toolId,
      toolName: toolId,
      installed: false,
      signals: {},
      configuredForStali: false,
      state: "absent",
      configPath: "",
    };
  }

  const scan = ctx ?? (await buildDiscoveryScanContext());
  const manual = MANUAL_TOOL_IDS.has(tool.id);
  const resolved = await resolveToolConfigPath(tool.id);
  const configPath = resolveHomePath(health?.configPath ?? resolved?.chosen ?? tool.configFile);
  const config = manual ? false : (health?.exists ?? resolved?.exists ?? (await pathExists(configPath)));
  const vscodeMarkers = TOOL_VSCODE_EXTENSIONS[tool.id];

  const [home, macApp, linuxPkg] = await Promise.all([
    probeHomeMarkers(tool.id),
    probeMacosApplications(tool.id),
    probeLinuxPackages(tool.id, scan),
  ]);

  const binary = probeBinary(tool.id, scan.binaries);
  const vscodeHit = vscodeMarkers ? hasIdeExtensionFromIndex(scan.ideEntries, vscodeMarkers) : false;
  const running = probeRunningProcessFromList(scan.processLines, tool.id);

  const signals: Partial<Record<DiscoverySignal, boolean>> = {};
  if (binary.found) signals.binary = true;
  if (config) signals.config = true;
  if (vscodeHit) signals.vscode = true;
  if (home) signals.home = true;
  if (running) signals.process = true;
  if (macApp) signals.application = true;
  if (linuxPkg) signals.package = true;

  const installed = Object.keys(signals).length > 0;
  const { state, detail } = await classifyTool(tool.id, installed, scan.urls);

  return {
    toolId: tool.id,
    toolName: tool.name,
    installed,
    signals,
    configuredForStali: state === "connected",
    state,
    stateDetail: detail,
    binaryPath: binary.path,
    configPath,
  };
}

export async function discoverInstalledTools(
  opts?: DiscoverInstalledToolsOptions
): Promise<ToolDiscoveryEntry[]> {
  const ctx = opts?.ctx ?? (await buildDiscoveryScanContext());
  const byId = new Map((opts?.health ?? []).map((h) => [h.toolId, h]));
  return Promise.all(
    SUPPORTED_TOOLS.map((tool) => discoverTool(tool.id, byId.get(tool.id), ctx))
  );
}

export async function discoverInstalledToolIds(
  opts?: DiscoverInstalledToolsOptions
): Promise<string[]> {
  const entries = await discoverInstalledTools(opts);
  return entries.filter((e) => e.installed).map((e) => e.toolId);
}

export function formatDiscoverySignal(signals: Partial<Record<DiscoverySignal, boolean>>): string {
  const parts: string[] = [];
  if (signals.binary) parts.push("binary");
  if (signals.config) parts.push("config");
  if (signals.vscode) parts.push("vscode");
  if (signals.home) parts.push("home");
  if (signals.process) parts.push("process");
  if (signals.application) parts.push("app");
  if (signals.package) parts.push("package");
  return parts.length > 0 ? parts.join("+") : "—";
}
