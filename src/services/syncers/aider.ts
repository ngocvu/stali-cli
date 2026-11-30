import path from "path";
import os from "os";
import fs from "fs/promises";
import { SyncerResult } from "../../types";
import { writeFileAtomic, restrictFilePermissions } from "../../utils/file";
import { createTimestampBackup } from "../../utils/backup";
import { isStaliLikeUrl } from "../../utils/stali-urls";
import { resolveToolConfigPath } from "./paths";
import type { SyncOptions } from "./sync-options";
import { resolveSyncUrls } from "./sync-options";

export const AIDER_CONFIG_PATH = process.env.AIDER_CONFIG_FILE?.trim() || path.join(os.homedir(), ".aider.conf.yml");

const AIDER_KEYS = ["openai-api-base", "openai-api-key", "model"] as const;
type AiderKey = (typeof AIDER_KEYS)[number];

async function aiderPath(): Promise<string> {
  const info = await resolveToolConfigPath("aider");
  return info?.chosen ?? AIDER_CONFIG_PATH;
}

function keyOfLine(line: string): string | null {
  const m = /^([A-Za-z0-9_-]+)\s*:(?:\s|$)/.exec(line);
  return m ? m[1] : null;
}

function scalarOf(line: string): string {
  let v = line.slice(line.indexOf(":") + 1).trim();
  const quoted = /^(["'])(.*)\1/.exec(v);
  if (quoted) return quoted[2];
  const hash = v.search(/\s#/);
  if (hash >= 0) v = v.slice(0, hash).trim();
  return v;
}

export function readAiderKeys(text: string): Partial<Record<AiderKey, string>> {
  const out: Partial<Record<AiderKey, string>> = {};
  for (const line of text.split(/\r?\n/)) {
    const key = keyOfLine(line);
    if (key && (AIDER_KEYS as readonly string[]).includes(key) && !(key in out)) {
      out[key as AiderKey] = scalarOf(line);
    }
  }
  return out;
}

export function upsertAiderKeys(
  text: string,
  values: Partial<Record<AiderKey, string | null>>
): string {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text === "" ? [] : text.split(/\r?\n/);
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  const pending = new Map(Object.entries(values) as [AiderKey, string | null][]);
  const written = new Set<string>();
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const key = keyOfLine(lines[i]);
    if (!key || !pending.has(key as AiderKey)) {
      out.push(lines[i]);
      continue;
    }
    while (i + 1 < lines.length && /^[ \t]+\S/.test(lines[i + 1])) i++;
    const value = pending.get(key as AiderKey);
    if (value !== null && value !== undefined && !written.has(key)) {
      out.push(`${key}: ${JSON.stringify(value)}`);
      written.add(key);
    }
  }
  for (const [key, value] of pending) {
    if (value !== null && value !== undefined && !written.has(key)) out.push(`${key}: ${JSON.stringify(value)}`);
  }
  return out.length === 0 ? "" : out.join(eol) + eol;
}

async function readText(configPath: string): Promise<string> {
  try {
    return await fs.readFile(configPath, "utf-8");
  } catch (e: any) {
    if (e?.code === "ENOENT") return "";
    throw e;
  }
}

async function writeText(configPath: string, text: string): Promise<void> {
  await writeFileAtomic(configPath, text);
  await restrictFilePermissions(configPath);
}

export async function patchAiderSettings(
  apiKey: string,
  model = "gpt-5.6-sol",
  syncOptions?: SyncOptions
): Promise<SyncerResult> {
  const urls = resolveSyncUrls(syncOptions);
  const configPath = await aiderPath();
  const modelId = model.trim() || "gpt-5.6-sol";
  try {
    const backupPath = await createTimestampBackup(configPath);
    const text = await readText(configPath);
    const next = upsertAiderKeys(text, {
      "openai-api-base": urls.openAiBaseUrl,
      "openai-api-key": apiKey.trim(),
      model: modelId.startsWith("openai/") ? modelId : `openai/${modelId}`,
    });
    await writeText(configPath, next);
    return {
      toolId: "aider",
      toolName: "Aider",
      success: true,
      message: `Cấu hình Aider thành công! (${configPath})`,
      configPath,
      backupPath: backupPath || undefined,
    };
  } catch (e: any) {
    return {
      toolId: "aider",
      toolName: "Aider",
      success: false,
      message: "Lỗi cấu hình Aider",
      configPath,
      error: e?.message || String(e),
    };
  }
}

export async function resetAiderSettings(): Promise<SyncerResult> {
  try {
    const configPath = await aiderPath();
    const text = await readText(configPath);
    const keys = readAiderKeys(text);
    if (!isStaliLikeUrl(keys["openai-api-base"])) {
      return {
        toolId: "aider",
        toolName: "Aider",
        success: true,
        message: "Aider không trỏ Stali — không có gì để reset.",
        configPath,
      };
    }
    const backupPath = await createTimestampBackup(configPath);
    const removal: Partial<Record<AiderKey, null>> = { "openai-api-base": null, "openai-api-key": null };
    if (keys.model?.startsWith("openai/")) removal.model = null;
    await writeText(configPath, upsertAiderKeys(text, removal));
    return {
      toolId: "aider",
      toolName: "Aider",
      success: true,
      message: "Đã reset cấu hình Aider về mặc định!",
      configPath,
      backupPath: backupPath || undefined,
    };
  } catch (e: any) {
    return {
      toolId: "aider",
      toolName: "Aider",
      success: false,
      message: "Lỗi khi reset Aider",
      error: e?.message || String(e),
    };
  }
}
