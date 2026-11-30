import fs from "fs/promises";
import path from "path";
import crypto from "crypto";

export interface ChecksumManifest {
  version: string;
  files: Record<string, string>;
}

export async function loadChecksumManifest(
  installRoot: string
): Promise<ChecksumManifest | null> {
  const manifestPath = path.join(installRoot, "dist", "checksums.json");
  try {
    const raw = await fs.readFile(manifestPath, "utf8");
    return JSON.parse(raw) as ChecksumManifest;
  } catch {
    return null;
  }
}

export async function verifyDistChecksums(
  installRoot: string
): Promise<{ ok: boolean; checked: number; errors: string[] }> {
  const manifest = await loadChecksumManifest(installRoot);
  if (!manifest?.files) {
    return { ok: false, checked: 0, errors: ["dist/checksums.json thiếu hoặc không hợp lệ"] };
  }

  const errors: string[] = [];
  let checked = 0;
  for (const [rel, expected] of Object.entries(manifest.files)) {
    const filePath = path.join(installRoot, rel);
    try {
      const buf = await fs.readFile(filePath);
      const hash = crypto.createHash("sha256").update(buf).digest("hex");
      checked++;
      if (hash !== expected) {
        errors.push(`${rel}: checksum mismatch`);
      }
    } catch {
      errors.push(`${rel}: missing`);
    }
  }
  return { ok: errors.length === 0, checked, errors };
}

export function parseSha256Sums(text: string, assetName: string): string | null {
  for (const line of text.split(/\r?\n/)) {
    const m = /^([0-9a-fA-F]{64})\s+\*?(.+?)\s*$/.exec(line.trim());
    if (m && path.basename(m[2]) === assetName) return m[1].toLowerCase();
  }
  const single = /^([0-9a-fA-F]{64})\s*$/.exec(text.trim());
  return single ? single[1].toLowerCase() : null;
}

export function sha256Hex(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}
