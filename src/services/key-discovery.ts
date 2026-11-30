
import { loadStaliConfig } from "./config";
import { readJsonFileDetailed, readTomlFileDetailed } from "../utils/file";
import { resolveToolConfigPath } from "./syncers/paths";
import { isValidStaliTokenFormat } from "../utils/token";

export interface DiscoveredKey {
  key: string;

  source: string;
}

async function candidateKeys(): Promise<Array<{ key: string; source: string }>> {
  const out: Array<{ key: string; source: string }> = [];

  const cfg = await loadStaliConfig();
  if (cfg?.apiKey?.trim()) {
    out.push({ key: cfg.apiKey.trim(), source: "~/.stali/config.json" });
  }

  try {
    const p = (await resolveToolConfigPath("claude"))?.chosen;
    if (p) {
      const { data } = await readJsonFileDetailed<any>(p);
      const k = data?.env?.ANTHROPIC_AUTH_TOKEN;
      if (typeof k === "string" && k.trim()) out.push({ key: k.trim(), source: p });
    }
  } catch {
    
  }

  try {
    const p = (await resolveToolConfigPath("codex"))?.chosen;
    if (p) {
      const authPath = p.replace(/config\.toml$/, "auth.json");
      const { data } = await readJsonFileDetailed<any>(authPath);
      const k = data?.OPENAI_API_KEY;
      if (typeof k === "string" && k.trim()) out.push({ key: k.trim(), source: authPath });
    }
  } catch {
    
  }

  try {
    const p = (await resolveToolConfigPath("qwen"))?.chosen;
    if (p) {
      const { data } = await readJsonFileDetailed<any>(p);
      const k = data?.security?.auth?.apiKey;
      if (typeof k === "string" && k.trim()) out.push({ key: k.trim(), source: p });
    }
  } catch {
    
  }

  for (const name of ["STALI_API_KEY", "ANTHROPIC_AUTH_TOKEN", "OPENAI_API_KEY"]) {
    const v = process.env[name]?.trim();
    if (v) out.push({ key: v, source: `$${name}` });
  }

  return out;
}

export async function discoverStaliKey(): Promise<DiscoveredKey | null> {
  const candidates = await candidateKeys();
  for (const c of candidates) {
    if (isValidStaliTokenFormat(c.key)) return { key: c.key, source: c.source };
  }
  return null;
}

export async function discoverAllStaliKeys(): Promise<DiscoveredKey[]> {
  const candidates = await candidateKeys();
  return candidates.filter((c) => isValidStaliTokenFormat(c.key));
}
