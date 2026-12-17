import { describe, expect, it } from "vitest";
import { app } from "./app";

describe("@campus/api health & error envelope", () => {
  it("returns 200 on GET /api/v1/health", async () => {
    const res = await app.request("/api/v1/health", undefined, {
      ENVIRONMENT: "test",
      APP_ORIGIN: "http://localhost:3000",
      MIN_APP_VERSION: "1.0.0",
    } as never);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; service: string };
    expect(body.ok).toBe(true);
    expect(body.service).toBe("campus-api");
  });

  it("returns standard error envelope with requestId on 404", async () => {
    const res = await app.request("/api/v1/does-not-exist", undefined, {
      ENVIRONMENT: "test",
      APP_ORIGIN: "http://localhost:3000",
      MIN_APP_VERSION: "1.0.0",
    } as never);
    expect(res.status).toBe(404);
    const body = (await res.json()) as {
      error: { code: string; message: string; requestId: string };
    };
    expect(body.error.code).toBe("NOT_FOUND");
    expect(body.error.requestId).toBeTruthy();
  });
});
