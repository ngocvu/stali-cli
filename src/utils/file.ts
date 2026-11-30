import fs from "fs/promises";
import path from "path";
import os from "os";
import { parseTOML, stringifyTOML } from "confbox";
import {
  parseJsoncText,
  hasComments as textHasComments,
  setJsoncValue,
  deleteJsoncKey,
  detectEol,
} from "./jsonc";

export function resolveHomePath(filePath: string): string {
  if (filePath.startsWith("~")) {
    return path.join(os.homedir(), filePath.slice(1));
  }
  return filePath;
}

export async function ensureParentDir(filePath: string): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
}

export async function restrictFilePermissions(filePath: string): Promise<void> {
  try {
    await fs.chmod(filePath, 0o600);
  } catch {
    
  }
}

export async function writeFileAtomic(
  filePath: string,
  content: string | Buffer,
  options?: { mode?: number }
): Promise<void> {
  await ensureParentDir(filePath);
  const dir = path.dirname(filePath);
  const tmp = path.join(
    dir,
    `.${path.basename(filePath)}.stali-${process.pid}-${Date.now().toString(36)}.tmp`
  );
  let mode = options?.mode ?? 0o600;
  if (options?.mode === undefined) {
    try {
      mode = (await fs.stat(filePath)).mode & 0o777;
    } catch {}
  }
  try {
    await fs.writeFile(tmp, content, { mode });
    await fs.chmod(tmp, mode);
    await fs.rename(tmp, filePath);
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => {});
    throw e;
  }
}

export interface JsonFileRead<T = any> {

  data: T | null;

  exists: boolean;

  corrupt: boolean;

  text: string;

  hasComments: boolean;
}

export async function readJsonFileDetailed<T = any>(
  filePath: string
): Promise<JsonFileRead<T>> {
  let text = "";
  let exists = false;
  try {
    text = await fs.readFile(filePath, "utf-8");
    exists = true;
  } catch {
    return { data: null, exists: false, corrupt: false, text: "", hasComments: false };
  }

  if (text.trim() === "") {
    return { data: null, exists: true, corrupt: false, text, hasComments: false };
  }

  const { data, errors } = parseJsoncText<T>(text);
  return {
    data,
    exists: true,
    corrupt: errors.length > 0 || data === null,
    text,
    hasComments: textHasComments(text),
  };
}

export async function readJsonFile<T = any>(filePath: string): Promise<T | null> {
  const { data } = await readJsonFileDetailed<T>(filePath);
  return data;
}

export class CorruptConfigError extends Error {
  constructor(public readonly filePath: string) {
    super(
      `File cấu hình hỏng định dạng: ${filePath} — không ghi đè để tránh mất dữ liệu. ` +
        `Sửa tay (hoặc sao lưu rồi xoá) file này rồi chạy lại.`
    );
    this.name = "CorruptConfigError";
  }
}

export async function readJsonFileForWrite<T = any>(
  filePath: string
): Promise<{ data: T; text: string; exists: boolean; hasComments: boolean }> {
  const read = await readJsonFileDetailed<T>(filePath);
  if (read.corrupt) throw new CorruptConfigError(filePath);
  return {
    data: (read.data ?? ({} as T)) as T,
    text: read.text,
    exists: read.exists,
    hasComments: read.hasComments,
  };
}

export async function writeJsonFile(
  filePath: string,
  data: any,
  options?: { spaces?: number; secure?: boolean; eol?: string }
): Promise<void> {
  const spaces = options?.spaces ?? 2;
  let content = JSON.stringify(data, null, spaces);
  if (options?.eol) content = content.split("\n").join(options.eol);
  await writeFileAtomic(filePath, content);
  if (options?.secure !== false) {
    await restrictFilePermissions(filePath);
  }
}

function hasJsonPath(obj: unknown, path: (string | number)[]): boolean {
  let cur: any = obj;
  for (const seg of path) {
    if (cur === null || cur === undefined || typeof cur !== "object") return false;
    if (!Object.prototype.hasOwnProperty.call(cur, seg)) return false;
    cur = cur[seg];
  }
  return true;
}

export async function patchJsoncFile(
  filePath: string,
  patch: {
    set?: Array<{ path: (string | number)[]; value: unknown }>;
    remove?: Array<(string | number)[]>;
  },
  options?: { secure?: boolean; spaces?: number }
): Promise<boolean> {
  const read = await readJsonFileDetailed(filePath);
  if (read.corrupt) return false;

  const spaces = options?.spaces ?? 2;
  let text = read.text.trim() === "" ? "{}" : read.text;
  const eol = read.text ? detectEol(read.text) : "\n";
  const parsed = read.data;

  for (const p of patch.remove ?? []) {
    if (!hasJsonPath(parsed, p)) continue;
    try {
      text = deleteJsoncKey(text, p);
    } catch {
      
    }
  }
  for (const s of patch.set ?? []) {
    text = setJsoncValue(text, s.path, s.value);
  }

  if (!read.text.includes("\n") && !read.hasComments) {

    try {
      text = JSON.stringify(JSON.parse(text), null, spaces);
    } catch {
      
    }
  } else {
    text = text.replace(/\r?\n/g, eol);
  }
  if (!text.endsWith("\n")) text += eol;

  await writeFileAtomic(filePath, text);
  if (options?.secure !== false) {
    await restrictFilePermissions(filePath);
  }
  return true;
}

export async function readTomlFile<T = any>(filePath: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, "utf-8");
    return parseTOML(raw) as T;
  } catch {
    return null;
  }
}

export async function readTomlFileDetailed<T = any>(
  filePath: string
): Promise<{ data: T | null; exists: boolean; corrupt: boolean; text: string }> {
  let text = "";
  try {
    text = await fs.readFile(filePath, "utf-8");
  } catch {
    return { data: null, exists: false, corrupt: false, text: "" };
  }
  if (text.trim() === "") return { data: null, exists: true, corrupt: false, text };
  try {
    return { data: parseTOML(text) as T, exists: true, corrupt: false, text };
  } catch {
    return { data: null, exists: true, corrupt: true, text };
  }
}

export async function writeTomlFile(
  filePath: string,
  data: any,
  options?: { secure?: boolean }
): Promise<void> {
  const content = stringifyTOML(data);
  await writeFileAtomic(filePath, content);
  if (options?.secure !== false) {
    await restrictFilePermissions(filePath);
  }
}
