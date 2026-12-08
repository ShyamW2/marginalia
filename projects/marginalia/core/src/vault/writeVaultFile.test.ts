import { describe, expect, it, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { writeVaultFile } from "./writeVaultFile.js";

describe("writeVaultFile", () => {
  let vaultPath: string;

  beforeEach(() => {
    vaultPath = fs.mkdtempSync(path.join(os.tmpdir(), "marginalia-vault-"));
  });

  afterEach(() => {
    fs.rmSync(vaultPath, { recursive: true, force: true });
  });

  it("writes a file, creating parent directories", async () => {
    const target = await writeVaultFile(vaultPath, "Readings/My Book/01 - note.md", "hello");
    expect(fs.readFileSync(target, "utf8")).toBe("hello");
    expect(target.startsWith(path.resolve(vaultPath))).toBe(true);
  });

  it("rejects a relative path that escapes the vault root", async () => {
    await expect(writeVaultFile(vaultPath, "../../etc/passwd", "pwned")).rejects.toThrow();
  });

  it("rejects an absolute path outside the vault", async () => {
    await expect(writeVaultFile(vaultPath, "/etc/passwd", "pwned")).rejects.toThrow();
  });

  it("rejects a path that traverses out and back in to a sibling", async () => {
    await expect(writeVaultFile(vaultPath, "Concepts/../../outside.md", "pwned")).rejects.toThrow();
  });
});
