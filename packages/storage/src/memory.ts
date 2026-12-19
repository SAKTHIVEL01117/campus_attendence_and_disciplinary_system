import {
  sanitizeStorageKey,
  StorageError,
  type SignedUploadUrlOptions,
  type SignedUrlOptions,
  type StorageAdapter,
  type StorageDownloadResult,
  type StorageObjectMetadata,
  type StorageUploadOptions,
} from "./types";

interface StoredEntry {
  bytes: Uint8Array;
  contentType: string;
  lastModified: string;
}

/**
 * In-memory StorageAdapter for unit and integration tests.
 */
export class MemoryStorageAdapter implements StorageAdapter {
  private readonly store = new Map<string, StoredEntry>();

  async upload(
    rawKey: string,
    data: Uint8Array | ArrayBuffer | string,
    options: StorageUploadOptions
  ): Promise<StorageObjectMetadata> {
    const key = sanitizeStorageKey(rawKey);
    const bytes =
      typeof data === "string"
        ? new TextEncoder().encode(data)
        : data instanceof Uint8Array
          ? new Uint8Array(data)
          : new Uint8Array(data);
    const lastModified = new Date().toUTCString();
    this.store.set(key, { bytes, contentType: options.contentType, lastModified });
    return {
      key,
      contentType: options.contentType,
      contentLength: bytes.byteLength,
      lastModified,
    };
  }

  async download(rawKey: string): Promise<StorageDownloadResult | null> {
    const key = sanitizeStorageKey(rawKey);
    const entry = this.store.get(key);
    if (!entry) return null;
    const copy = new Uint8Array(entry.bytes);
    return {
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(copy);
          controller.close();
        },
      }),
      contentType: entry.contentType,
      contentLength: copy.byteLength,
    };
  }

  async delete(rawKey: string): Promise<void> {
    const key = sanitizeStorageKey(rawKey);
    this.store.delete(key);
  }

  async exists(rawKey: string): Promise<boolean> {
    const key = sanitizeStorageKey(rawKey);
    return this.store.has(key);
  }

  async getMetadata(rawKey: string): Promise<StorageObjectMetadata | null> {
    const key = sanitizeStorageKey(rawKey);
    const entry = this.store.get(key);
    if (!entry) return null;
    return {
      key,
      contentType: entry.contentType,
      contentLength: entry.bytes.byteLength,
      lastModified: entry.lastModified,
    };
  }

  async getSignedUploadUrl(
    rawKey: string,
    options: SignedUploadUrlOptions
  ): Promise<string> {
    const key = sanitizeStorageKey(rawKey);
    const ttl = Math.max(1, Math.min(3600, options.expiresInSeconds ?? 300));
    const exp = Date.now() + ttl * 1000;
    return `https://memory.storage.local/${key}?method=PUT&ct=${encodeURIComponent(options.contentType)}&exp=${exp}`;
  }

  async getSignedDownloadUrl(
    rawKey: string,
    options?: SignedUrlOptions
  ): Promise<string> {
    const key = sanitizeStorageKey(rawKey);
    const ttl = Math.max(1, Math.min(3600, options?.expiresInSeconds ?? 300));
    const exp = Date.now() + ttl * 1000;
    return `https://memory.storage.local/${key}?method=GET&exp=${exp}`;
  }

  /**
   * Validates a memory-signed URL for expiry in tests.
   */
  verifyMemorySignedUrl(url: string, nowMs = Date.now()): boolean {
    const parsed = new URL(url);
    const exp = Number(parsed.searchParams.get("exp") ?? "0");
    if (!exp || exp <= nowMs) {
      throw new StorageError("STORAGE_AUTH_ERROR", "Signed URL has expired.", 403);
    }
    return true;
  }
}
