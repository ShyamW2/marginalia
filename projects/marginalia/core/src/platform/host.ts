/**
 * What core/ needs from whatever is running it (IPAD.md §3.2). Each seam has
 * two implementations — Node in server/, and a Web Worker in ios/ (M53). `Db`
 * is separate (db.ts): it is passed to every function that needs it, as it
 * always was. `Zip` is not here because fflate runs on both hosts (zip.ts).
 *
 * A host installs itself once, before anything else in core is called.
 */
import type { LLMProviderId, ProviderProfile } from "@marginalia/shared";
import type { LLMProvider } from "../llm/provider.js";
import type { Db } from "./db.js";

/** The named places the app keeps files. The vault is not one: it is a folder
 * the reader picks, so it arrives as a `base` argument. */
export type FileRoot = "library" | "digests" | "models" | "dictionary";

export interface FileReader {
  readonly size: number;
  /** Fills `target` from `position`, up to its length. */
  read(target: Uint8Array, position: number): Promise<void>;
  close(): Promise<void>;
}

/**
 * A "location" is the host's own address for a file — an absolute path on the
 * desktop. It is what `resources.file_path` stores, so core treats it as
 * opaque and builds one only through `locate`, `join` and `resolveWithin`.
 *
 * Asynchronous, unlike `Db`: OPFS directory operations and the iOS vault
 * plugin have no synchronous form.
 */
export interface Files {
  locate(root: FileRoot, ...segments: string[]): string;
  join(base: string, ...segments: string[]): string;
  /** `join` for paths that must stay inside `base`: null if `relPath` escapes. */
  resolveWithin(base: string, relPath: string): string | null;
  read(location: string): Promise<Uint8Array>;
  /** Creates parent directories as needed. */
  write(location: string, data: Uint8Array | string): Promise<void>;
  exists(location: string): Promise<boolean>;
  /** Entry names in a directory. Rejects if it does not exist. */
  list(location: string): Promise<string[]>;
  /** Removing a file that is not there is not an error. */
  remove(location: string): Promise<void>;
  openReader(location: string): Promise<FileReader>;
}

export interface RasterSurface {
  /** The platform's 2D context: handed to pdf.js, and drawn into when cropping. */
  readonly context: { drawImage(image: never, x: number, y: number): void };
  toPng(): Promise<Uint8Array>;
}

/** Every method may reject: PDF rasterization degrades to text-only (PDF.md §3). */
export interface CanvasHost {
  create(width: number, height: number): Promise<RasterSurface>;
  decodePng(png: Uint8Array): Promise<unknown>;
}

/**
 * SHA-256 of the parts in order (strings as UTF-8), as hex. Synchronous, which
 * rules out WebCrypto: `node:crypto` on the desktop, a JavaScript digest on
 * iOS. Both must agree byte for byte — resource ids are these hashes.
 */
export interface Hash {
  sha256Hex(...parts: (string | Uint8Array)[]): string;
  /** The same digest over a stored file followed by `suffix`, without needing
   * the whole file in memory (M46, DESKTOP.md §4.3). */
  sha256FileHex(location: string, suffix: string): Promise<string>;
}

export type SecretField = "anthropicApiKey" | "openaiApiKey";

/**
 * API keys. Synchronous reads, because `getProvider` is: a host whose keystore
 * is asynchronous (the Keychain) loads it before installing and writes through.
 */
export interface Secrets {
  get(db: Db, profileId: string, field: SecretField): string;
  set(db: Db, profileId: string, field: SecretField, value: string): void;
  /** The profile is being deleted. */
  forget(db: Db, profileId: string): void;
}

/** What this host can do. The UI hides what is false, never asks the platform's name. */
export interface PlatformCapabilities {
  audio: boolean;
  cliProviders: boolean;
  vault: boolean;
  /** The vault is a folder the reader picks (iOS: a security-scoped bookmark,
   * through `/api/vault/folder`), not a path typed into Settings. */
  vaultPicker: boolean;
  /** The platform's own text edit menu (Copy, Look Up…) appears over a touch
   * selection, so the selection pill takes the other side of it (M50.5 B2).
   * True wherever web content cannot suppress it, which includes a desktop host
   * read from iPad Safari; false in the iOS app, which suppresses it natively
   * (M54, decisions.md 2026-12-08 "M50.5 §A"). */
  editMenu: boolean;
  /** Element fullscreen exists (`requestFullscreen`). False in the iOS app:
   * `WKWebView` does not enable it, so the reader's fullscreen control becomes
   * focus mode there instead of a relayout with no fullscreen behind it (M58). */
  fullscreen: boolean;
}

export interface Platform {
  capabilities(): PlatformCapabilities;
}

/** Builds a provider from a profile, or null if the profile is incomplete. */
export type ProviderFactory = (
  profile: ProviderProfile,
  maxResponseTokens?: number,
) => { provider: LLMProvider; model: string } | null;

export interface Host {
  files: Files;
  canvas: CanvasHost;
  hash: Hash;
  secrets: Secrets;
  platform: Platform;
  /** Providers only this host can run. `openai-compatible` is built into core. */
  providers: Partial<Record<LLMProviderId, ProviderFactory>>;
  /** A resource has been deleted: drop whatever only this host keeps for it. */
  forgetResource?(resourceId: string): Promise<void>;
}

let installed: Host | undefined;

export function setHost(host: Host): void {
  installed = host;
}

export function getHost(): Host {
  if (!installed) throw new Error("no host installed: call setHost() before using core");
  return installed;
}
