import { B2StorageAdapter } from "./b2";
import type { StorageAdapter } from "./types";

export * from "./types";
export * from "./sigv4";
export * from "./b2";
export * from "./memory";

export interface B2Env {
  B2_ENDPOINT?: string;
  B2_REGION?: string;
  B2_BUCKET_NAME?: string;
  B2_ACCESS_KEY_ID?: string;
  B2_SECRET_ACCESS_KEY?: string;
  STORAGE?: StorageAdapter;
}

/**
 * Resolves a StorageAdapter from injected test adapter or Backblaze B2 env vars.
 */
export function getStorageAdapter(env: B2Env): StorageAdapter {
  if (env.STORAGE) return env.STORAGE;
  return new B2StorageAdapter({
    endpoint: env.B2_ENDPOINT ?? "",
    region: env.B2_REGION ?? "",
    bucketName: env.B2_BUCKET_NAME ?? "",
    accessKeyId: env.B2_ACCESS_KEY_ID ?? "",
    secretAccessKey: env.B2_SECRET_ACCESS_KEY ?? "",
  });
}
