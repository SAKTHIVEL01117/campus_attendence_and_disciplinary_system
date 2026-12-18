import { describe, expect, it } from "vitest";
import {
  B2StorageAdapter,
  MemoryStorageAdapter,
  presignS3Url,
  sanitizeStorageKey,
  StorageError,
} from "./index";

describe("@campus/storage", () => {
  it("rejects path traversal and unsafe keys", () => {
    expect(() => sanitizeStorageKey("../secret.jpg")).toThrow(StorageError);
    expect(() => sanitizeStorageKey("/leading/slash.jpg")).toThrow(StorageError);
    expect(() => sanitizeStorageKey("evidence\\win.jpg")).toThrow(StorageError);
    expect(() => sanitizeStorageKey("evidence//double.jpg")).toThrow(StorageError);
    expect(() => sanitizeStorageKey("evidence/bad name.jpg")).toThrow(StorageError);
    expect(sanitizeStorageKey("evidence/0193a-test_1.jpg")).toBe(
      "evidence/0193a-test_1.jpg"
    );
  });

  it("supports upload, exists, metadata, download, signed URLs, and delete in MemoryStorageAdapter", async () => {
    const adapter = new MemoryStorageAdapter();
    const data = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    const meta = await adapter.upload("evidence/test-1.jpg", data, {
      contentType: "image/jpeg",
    });
    expect(meta.contentLength).toBe(4);
    expect(await adapter.exists("evidence/test-1.jpg")).toBe(true);

    const head = await adapter.getMetadata("evidence/test-1.jpg");
    expect(head?.contentType).toBe("image/jpeg");

    const dl = await adapter.download("evidence/test-1.jpg");
    expect(dl).not.toBeNull();
    const buf = new Uint8Array(await new Response(dl!.body).arrayBuffer());
    expect(Array.from(buf)).toEqual([0xff, 0xd8, 0xff, 0xe0]);

    const getUrl = await adapter.getSignedDownloadUrl("evidence/test-1.jpg", {
      expiresInSeconds: 60,
    });
    expect(adapter.verifyMemorySignedUrl(getUrl, Date.now())).toBe(true);
    expect(() =>
      adapter.verifyMemorySignedUrl(getUrl, Date.now() + 120_000)
    ).toThrow(StorageError);

    const putUrl = await adapter.getSignedUploadUrl("evidence/test-2.jpg", {
      contentType: "image/jpeg",
      expiresInSeconds: 60,
    });
    expect(putUrl).toContain("method=PUT");

    await adapter.delete("evidence/test-1.jpg");
    expect(await adapter.exists("evidence/test-1.jpg")).toBe(false);
    expect(await adapter.download("evidence/test-1.jpg")).toBeNull();
  });

  it("rejects missing B2 credentials and generates valid SigV4 presigned URLs", async () => {
    expect(
      () =>
        new B2StorageAdapter({
          endpoint: "s3.us-east-005.backblazeb2.com",
          region: "us-east",
          bucketName: "campus-disciplinary-system",
          accessKeyId: "",
          secretAccessKey: "",
        })
    ).toThrow(StorageError);

    const url = await presignS3Url(
      {
        endpoint: "s3.us-east-005.backblazeb2.com",
        region: "us-east",
        bucketName: "campus-disciplinary-system",
        accessKeyId: "test-key",
        secretAccessKey: "test-secret",
      },
      {
        method: "GET",
        key: "evidence/sample.jpg",
        expiresInSeconds: 120,
        now: new Date("2026-12-18T00:00:00.000Z"),
      }
    );

    const parsed = new URL(url);
    expect(parsed.hostname).toBe("s3.us-east-005.backblazeb2.com");
    expect(parsed.pathname).toBe("/campus-disciplinary-system/evidence/sample.jpg");
    expect(parsed.searchParams.get("X-Amz-Algorithm")).toBe("AWS4-HMAC-SHA256");
    expect(parsed.searchParams.get("X-Amz-Expires")).toBe("120");
    expect(parsed.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
  });
});
