import { afterEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { DELETE, GET, PATCH, POST, PUT } from "./route";

describe("API proxy route (/api/[...path])", () => {
  afterEach(() => {
    delete (globalThis as { __env__?: unknown }).__env__;
    vi.restoreAllMocks();
  });

  it("forwards method, query, headers (cookie/auth/idempotency/origin), strips host, and preserves Set-Cookie", async () => {
    const fetchMock = vi.fn<
      (url: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () => {
      return new Response(JSON.stringify({ ok: true }), {
        status: 201,
        headers: {
          "content-type": "application/json",
          "set-cookie": "campus_session=abc; HttpOnly; Path=/",
        },
      });
    });
    (globalThis as { __env__?: unknown }).__env__ = { API: { fetch: fetchMock } };

    const req = new Request("https://campus-web-staging.workers.dev/api/v1/issues?limit=10&cursor=c1", {
      method: "POST",
      headers: {
        host: "campus-web-staging.workers.dev",
        cookie: "campus_session=xyz",
        authorization: "Bearer tok",
        "idempotency-key": "idem-1",
        origin: "https://campus-web-staging.workers.dev",
        "content-type": "application/json",
      },
      body: JSON.stringify({ description: "test" }),
    }) as unknown as NextRequest;

    const res = await POST(req, {
      params: Promise.resolve({ path: ["v1", "issues"] }),
    });

    expect(res.status).toBe(201);
    expect(res.headers.get("set-cookie")).toContain("campus_session=abc");
    expect(await res.json()).toEqual({ ok: true });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0]!;
    expect(calledUrl).toBe("https://api.internal/api/v1/issues?limit=10&cursor=c1");
    expect(calledInit?.method).toBe("POST");
    const sentHeaders = new Headers(calledInit?.headers);
    expect(sentHeaders.get("host")).toBeNull();
    expect(sentHeaders.get("cookie")).toBe("campus_session=xyz");
    expect(sentHeaders.get("authorization")).toBe("Bearer tok");
    expect(sentHeaders.get("idempotency-key")).toBe("idem-1");
    expect(sentHeaders.get("origin")).toBe("https://campus-web-staging.workers.dev");
    expect(calledInit?.body).toBeInstanceOf(ArrayBuffer);
  });

  it("supports GET, PATCH, PUT, DELETE and omits body on GET", async () => {
    const fetchMock = vi.fn<
      (url: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () => new Response("ok", { status: 200 }));
    (globalThis as { __env__?: unknown }).__env__ = { API: { fetch: fetchMock } };

    for (const [fn, method] of [
      [GET, "GET"],
      [PATCH, "PATCH"],
      [PUT, "PUT"],
      [DELETE, "DELETE"],
    ] as const) {
      const req = new Request(`https://app.local/api/v1/health`, {
        method,
        body: method === "GET" ? undefined : "{}",
      }) as unknown as NextRequest;
      const res = await fn(req, { params: Promise.resolve({ path: ["v1", "health"] }) });
      expect(res.status).toBe(200);
    }

    expect(fetchMock.mock.calls[0]?.[1]?.body).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("returns 502 BAD_GATEWAY without leaking upstream details on fetch failure", async () => {
    (globalThis as { __env__?: unknown }).__env__ = {
      API: {
        fetch: async () => {
          throw new Error("internal secret connection refused");
        },
      },
    };

    const req = new Request("https://app.local/api/v1/health") as unknown as NextRequest;
    const res = await GET(req, { params: Promise.resolve({ path: ["v1", "health"] }) });
    expect(res.status).toBe(502);
    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("BAD_GATEWAY");
    expect(body.error.message).not.toContain("secret");
  });
});
