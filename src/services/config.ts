import fs from "fs/promises";
import { StaliConfigFile, StaliConfigFileSchema } from "../types";
import { readJsonFile, writeJsonFile } from "../utils/file";
import { createTimestampBackup } from "../utils/backup";
import { STALI_OPENAI_BASE_URL } from "../constants/api";
import {
  getStaliConfigPath,
  getStaliHome,
} from "../constants/paths";

export { getStaliHome, getStaliConfigPath } from "../constants/paths";
export { getStaliCliInstallDir, getStaliBinDir } from "../constants/paths";

export function getStaliConfigDir(): string {
  return getStaliHome();
}

export async function loadStaliConfig(): Promise<StaliConfigFile | null> {
  const configPath = getStaliConfigPath();
  const data = await readJsonFile(configPath);
  if (!data) return null;

  const parsed = StaliConfigFileSchema.safeParse(data);
  if (parsed.success) {
    return parsed.data;
  }
  return null;
}

export async function saveStaliConfig(
  updates: Partial<StaliConfigFile>
): Promise<StaliConfigFile> {
  const existing = await loadStaliConfig();
  if (!existing) await createTimestampBackup(getStaliConfigPath());
  const current = existing || {
    apiKey: "",
    baseUrl: STALI_OPENAI_BASE_URL,
    configuredApps: {},
  };

  const updated: StaliConfigFile = {
    ...current,
    ...updates,
    configuredApps: {
      ...(current.configuredApps || {}),
      ...(updates.configuredApps || {}),
    },
    lastUpdated: new Date().toISOString(),
  };

  await writeJsonFile(getStaliConfigPath(), updated, { secure: true });
  return updated;
}

export async function loadStaliConfigOrCorrupt(): Promise<{
  config: StaliConfigFile | null;
  corrupt: boolean;
}> {
  const configPath = getStaliConfigPath();
  const data = await readJsonFile(configPath);
  if (!data) {
    try {
      await fs.access(configPath);
      return { config: null, corrupt: true };
    } catch {
      return { config: null, corrupt: false };
    }
  }

  const parsed = StaliConfigFileSchema.safeParse(data);
  if (parsed.success) {
    return { config: parsed.data, corrupt: false };
  }
  return { config: null, corrupt: true };
}

export async function resetStaliConfig(): Promise<boolean> {
  try {
    await fs.unlink(getStaliConfigPath());
    return true;
  } catch {
    return false;
  }
}

export async function setStaliBaseUrl(baseUrl: string | null): Promise<StaliConfigFile> {
  if (baseUrl === null || baseUrl.trim() === "") {
    return saveStaliConfig({ baseUrl: STALI_OPENAI_BASE_URL });
  }

  const normalized = baseUrl.trim().replace(/\/+$/, "");
  try {
    const parsed = new URL(normalized);
    if (!["http:", "https:"].includes(parsed.protocol)) {
      throw new Error("Chỉ hỗ trợ http/https");
    }
  } catch {
    throw new Error(`URL không hợp lệ: ${baseUrl}`);
  }

  return saveStaliConfig({ baseUrl: normalized });
}
