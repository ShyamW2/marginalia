import { getHost } from "../platform/host.js";

/**
 * Writes `content` to `<vaultPath>/<relPath>`, creating parent directories
 * as needed. Refuses any `relPath` that would resolve outside the vault
 * root (SPEC: the vault must be un-manglable — this is the one seam every
 * vault write goes through).
 */
export async function writeVaultFile(vaultPath: string, relPath: string, content: string): Promise<string> {
  const { files } = getHost();
  const target = files.resolveWithin(vaultPath, relPath);
  if (target === null) {
    throw new Error(`refusing to write outside the vault: ${relPath}`);
  }

  await files.write(target, content);
  return target;
}
