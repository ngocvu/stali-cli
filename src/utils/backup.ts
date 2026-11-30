import fs from "fs/promises";
import { constants as fsConstants } from "fs";
import path from "path";

export function getTimestamp(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");

  const year = now.getFullYear();
  const month = pad(now.getMonth() + 1);
  const day = pad(now.getDate());
  const hours = pad(now.getHours());
  const minutes = pad(now.getMinutes());
  const seconds = pad(now.getSeconds());

  return `${year}${month}${day}_${hours}${minutes}${seconds}`;
}

const DEFAULT_BACKUP_KEEP = 10;

function backupKeepCount(): number {
  const raw = Number(process.env.STALI_BACKUP_KEEP);
  if (Number.isFinite(raw) && raw >= 0) return Math.trunc(raw);
  return DEFAULT_BACKUP_KEEP;
}

export class BackupRequiredError extends Error {
  constructor(filePath: string) {
    super(`Không thể tạo backup cho ${filePath}. Dùng --force để bỏ qua.`);
    this.name = "BackupRequiredError";
  }
}

async function restrictBackupPermissions(backupPath: string): Promise<void> {
  try {
    await fs.chmod(backupPath, 0o600);
  } catch {
    
  }
}

export async function pruneBackups(filePath: string, keep = backupKeepCount()): Promise<number> {
  if (keep < 0) return 0;
  const backups = await listBackupsForFile(filePath);
  const stale = backups.slice(keep);
  let removed = 0;
  for (const old of stale) {
    try {
      await fs.unlink(old);
      removed++;
    } catch {
      
    }
  }
  return removed;
}

export async function createTimestampBackup(
  filePath: string,
  options?: { requireExistingBackup?: boolean; keep?: number }
): Promise<string | null> {
  try {
    await fs.access(filePath);
  } catch {
    return null;
  }

  const timestamp = getTimestamp();
  let backupPath = `${filePath}.${timestamp}.bak`;

  try {
    for (let i = 0; ; i++) {
      try {
        await fs.copyFile(filePath, backupPath, fsConstants.COPYFILE_EXCL);
        break;
      } catch (e: any) {
        if (e?.code !== "EEXIST" || i >= 1000) throw e;
        backupPath = `${filePath}.${timestamp}${String(i + 1).padStart(3, "0")}.bak`;
      }
    }
    await restrictBackupPermissions(backupPath);
    await pruneBackups(filePath, options?.keep ?? backupKeepCount());
    return backupPath;
  } catch (error) {
    if (options?.requireExistingBackup) {
      throw new BackupRequiredError(filePath);
    }
    console.warn(`[stali] Warning: Failed to create backup for ${filePath}:`, error);
    return null;
  }
}

export async function listBackupsForFile(filePath: string): Promise<string[]> {
  const dir = path.dirname(filePath);
  const base = path.basename(filePath);
  const pattern = `${base}.`;
  const suffix = ".bak";

  let entries: string[];
  try {
    entries = await fs.readdir(dir);
  } catch {
    return [];
  }

  return entries
    .filter((name) => name.startsWith(pattern) && name.endsWith(suffix))
    .map((name) => path.join(dir, name))
    .sort((a, b) => {
      const x = a.slice(0, -4);
      const y = b.slice(0, -4);
      return x < y ? 1 : x > y ? -1 : 0;
    });
}

export async function restoreFromBackup(
  backupPath: string,
  targetPath?: string
): Promise<{ restored: string; target: string }> {
  const resolvedBackup = path.resolve(backupPath);
  if (!resolvedBackup.endsWith(".bak")) {
    throw new Error("File backup phải có đuôi .bak");
  }

  await fs.access(resolvedBackup);

  const target =
    targetPath ||
    resolvedBackup.replace(/\.(\d{8}_\d{6}\d{0,3})\.bak$/, "");

  if (!target || target === resolvedBackup) {
    throw new Error("Không xác định được file đích từ backup path");
  }

  await fs.copyFile(resolvedBackup, target);
  return { restored: resolvedBackup, target };
}
