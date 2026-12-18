import { presignS3Url, sha256HexBytes, signS3Headers } from "./sigv4";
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

export interface B2StorageConfig {
  endpoint: string;
  region: string;
  bucketName: string;
  accessKeyId: string;
  secretAccessKey: string;
}

const DEFAULT_SIGNED_TTL_SECONDS = 300;

function toUint8Array(data: Uint8Array | ArrayBuffer | string): Uint8Array {
  if (typeof data === "string") return new TextEncoder().encode(data);
  if (data instanceof Uint8Array) return data;
  return new Uint8Array(data);
}

/**
 * Backblaze B2 S3-compatible StorageAdapter for Cloudflare Workers and Node.
 */
export class B2StorageAdapter implements StorageAdapter {
  private readonly config: B2StorageConfig;

  constructor(config: B2StorageConfig) {
    if (
      !config.endpoint?.trim() ||
      !config.region?.trim() ||
      !config.bucketName?.trim() ||
      !config.accessKeyId?.trim() ||
      !config.secretAccessKey?.trim()
    ) {
      throw new StorageError(
        "STORAGE_CONFIG_ERROR",
        "Backblaze B2 storage credentials or bucket configuration is missing."
      );
    }
    this.config = {
      endpoint: config.endpoint.trim(),
      region: config.region.trim(),
      bucketName: config.bucketName.trim(),
      accessKeyId: config.accessKeyId.trim(),
      secretAccessKey: config.secretAccessKey.trim(),
    };
  }

  private assertOkOrThrow(res: Response, action: string): void {
    if (res.ok) return;
    if (res.status === 401 || res.status === 403) {
      throw new StorageError(
        "STORAGE_AUTH_ERROR",
        `Storage authentication failed during ${action}.`,
        res.status
      );
    }
    throw new StorageError(
      "STORAGE_REQUEST_FAILED",
      `Storage ${action} failed with status ${res.status}.`,
      res.status
    );
  }

  async upload(
    rawKey: string,
    data: Uint8Array | ArrayBuffer | string,
    options: StorageUploadOptions
  ): Promise<StorageObjectMetadata> {
    const key = sanitizeStorageKey(rawKey);
    const bytes = toUint8Array(data);
    const payloadHashHex = options.sha256 ?? (await sha256HexBytes(bytes));
    const extraHeaders: Record<string, string> = {
      "content-type": options.contentType,
    };
    for (const [mk, mv] of Object.entries(options.metadata ?? {})) {
      if (/^[a-zA-Z0-9_-]+$/.test(mk)) {
        extraHeaders[`x-amz-meta-${mk.toLowerCase()}`] = mv;
      }
    }

    const signed = await signS3Headers(this.config, {
      method: "PUT",
      key,
      payloadHashHex,
      headers: extraHeaders,
    });

    const res = await fetch(signed.url, {
      method: "PUT",
      headers: signed.headers,
      body: bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength
      ) as ArrayBuffer,
    });
    this.assertOkOrThrow(res, "upload");

    return {
      key,
      contentType: options.contentType,
      contentLength: bytes.byteLength,
      etag: res.headers.get("etag") ?? undefined,
    };
  }

  async download(rawKey: string): Promise<StorageDownloadResult | null> {
    const key = sanitizeStorageKey(rawKey);
    const emptyHash = await sha256HexBytes(new Uint8Array(0));
    const signed = await signS3Headers(this.config, {
      method: "GET",
      key,
      payloadHashHex: emptyHash,
    });

    const res = await fetch(signed.url, {
      method: "GET",
      headers: signed.headers,
    });
    if (res.status === 404) return null;
    this.assertOkOrThrow(res, "download");

    const lenHeader = res.headers.get("content-length");
    return {
      body: res.body,
      contentType: res.headers.get("content-type") ?? "application/octet-stream",
      contentLength: lenHeader ? Number(lenHeader) : undefined,
      etag: res.headers.get("etag") ?? undefined,
    };
  }

  async delete(rawKey: string): Promise<void> {
    const key = sanitizeStorageKey(rawKey);
    const emptyHash = await sha256HexBytes(new Uint8Array(0));
    const signed = await signS3Headers(this.config, {
      method: "DELETE",
      key,
      payloadHashHex: emptyHash,
    });

    const res = await fetch(signed.url, {
      method: "DELETE",
      headers: signed.headers,
    });
    if (res.status === 404) return;
    this.assertOkOrThrow(res, "delete");
  }

  async exists(rawKey: string): Promise<boolean> {
    const meta = await this.getMetadata(rawKey);
    return meta !== null;
  }

  async getMetadata(rawKey: string): Promise<StorageObjectMetadata | null> {
    const key = sanitizeStorageKey(rawKey);
    const emptyHash = await sha256HexBytes(new Uint8Array(0));
    const signed = await signS3Headers(this.config, {
      method: "HEAD",
      key,
      payloadHashHex: emptyHash,
    });

    const res = await fetch(signed.url, {
      method: "HEAD",
      headers: signed.headers,
    });
    if (res.status === 404) return null;
    this.assertOkOrThrow(res, "metadata lookup");

    return {
      key,
      contentType: res.headers.get("content-type") ?? "application/octet-stream",
      contentLength: Number(res.headers.get("content-length") ?? "0"),
      etag: res.headers.get("etag") ?? undefined,
      lastModified: res.headers.get("last-modified") ?? undefined,
    };
  }

  async getSignedUploadUrl(
    rawKey: string,
    options: SignedUploadUrlOptions
  ): Promise<string> {
    const key = sanitizeStorageKey(rawKey);
    return presignS3Url(this.config, {
      method: "PUT",
      key,
      contentType: options.contentType,
      expiresInSeconds: options.expiresInSeconds ?? DEFAULT_SIGNED_TTL_SECONDS,
    });
  }

  async getSignedDownloadUrl(
    rawKey: string,
    options?: SignedUrlOptions
  ): Promise<string> {
    const key = sanitizeStorageKey(rawKey);
    return presignS3Url(this.config, {
      method: "GET",
      key,
      expiresInSeconds: options?.expiresInSeconds ?? DEFAULT_SIGNED_TTL_SECONDS,
    });
  }
}
