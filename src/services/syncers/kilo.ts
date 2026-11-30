import path from "path";
import os from "os";
import { SyncerResult } from "../../types";
import { restoreToolConfig } from "./common";
import { resolveToolConfigPath } from "./paths";
import type { SyncOptions } from "./sync-options";
import { resolveSyncUrls } from "./sync-options";
import { patchOpenCodeFormatConfig } from "./opencode";

export const KILO_CONFIG_PATH = path.join(
  process.env.XDG_CONFIG_HOME?.trim() || path.join(os.homedir(), ".config"),
  "kilo",
  "kilo.json"
);

async function kiloPath(): Promise<string> {
  const info = await resolveToolConfigPath("kilo");
  return info?.chosen ?? KILO_CONFIG_PATH;
}

export async function patchKiloSettings(
  apiKey: string,
  model = "claude-fable-5",
  syncOptions?: SyncOptions
): Promise<SyncerResult> {
  return patchOpenCodeFormatConfig(
    "kilo",
    "Kilo Code",
    await kiloPath(),
    apiKey,
    model || "claude-fable-5",
    resolveSyncUrls(syncOptions)
  );
}

export async function resetKiloSettings(): Promise<SyncerResult> {
  return restoreToolConfig(await kiloPath());
}
