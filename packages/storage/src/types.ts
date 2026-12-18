export interface StorageObjectMetadata {
  key: string;
  contentType: string;
  contentLength: number;
  etag?: string;
  lastModified?: string;
}

export interface StorageDownloadResult {
  body: ReadableStream<Uint8Array> | null;
  contentType: string;
  contentLength?: number;
  etag?: string;
}

export interface StorageUploadOptions {
  contentType: string;
  sha256?: string;
  metadata?: Record<string, string>;
}

export interface SignedUrlOptions {
  expiresInSeconds?: number;
}

export interface SignedUploadUrlOptions extends SignedUrlOptions {
  contentType: string;
}

export type StorageErrorCode =
  | "STORAGE_CONFIG_ERROR"
  | "STORAGE_INVALID_KEY"
  | "STORAGE_AUTH_ERROR"
  | "STORAGE_REQUEST_FAILED";

export class StorageError extends Error {
  constructor(
    public readonly code: StorageErrorCode,
    message: string,
    public readonly status?: number
  ) {
    super(message);
    this.name = "StorageError";
  }
}

export interface StorageAdapter {
  upload(
    key: string,
    data: Uint8Array | ArrayBuffer | string,
    options: StorageUploadOptions
  ): Promise<StorageObjectMetadata>;
  download(key: string): Promise<StorageDownloadResult | null>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  getMetadata(key: string): Promise<StorageObjectMetadata | null>;
  getSignedUploadUrl(
    key: string,
    options: SignedUploadUrlOptions
  ): Promise<string>;
  getSignedDownloadUrl(
    key: string,
    options?: SignedUrlOptions
  ): Promise<string>;
}

/**
 * Validates and normalizes an object key, rejecting path traversal or unsafe characters.
 */
export function sanitizeStorageKey(rawKey: string): string {
  const key = rawKey.trim();
  if (!key || key.startsWith("/") || key.endsWith("/") || key.includes("\\")) {
    throw new StorageError("STORAGE_INVALID_KEY", "Invalid storage object key.");
  }
  if (key.includes("\0") || key.includes("//")) {
    throw new StorageError("STORAGE_INVALID_KEY", "Invalid storage object key.");
  }
  const segments = key.split("/");
  for (const seg of segments) {
    if (!seg || seg === "." || seg === ".." || !/^[a-zA-Z0-9._-]+$/.test(seg)) {
      throw new StorageError(
        "STORAGE_INVALID_KEY",
        "Storage key contains invalid path segments."
      );
    }
  }
  return key;
}
