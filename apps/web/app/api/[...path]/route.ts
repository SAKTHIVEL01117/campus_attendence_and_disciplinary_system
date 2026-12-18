import { NextRequest } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";

interface ServiceFetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

async function getApiBinding(): Promise<ServiceFetcher | null> {
  try {
    const ctx = await getCloudflareContext({ async: true });
    const env = ctx.env as { API?: ServiceFetcher } | undefined;
    if (env?.API) return env.API;
  } catch {
    // Not running inside Cloudflare Workers (e.g. local next dev or unit test)
  }
  const g = globalThis as { __env__?: { API?: ServiceFetcher } };
  return g.__env__?.API ?? null;
}

async function proxyToApi(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<Response> {
  const { path } = await context.params;
  const binding = await getApiBinding();
  const targetOrigin = binding
    ? "https://api.internal"
    : (process.env.NEXT_PUBLIC_API_ORIGIN ?? "http://localhost:8787");
  const url = new URL(req.url);
  const targetUrl = `${targetOrigin}/api/${path.join("/")}${url.search}`;

  const headers = new Headers(req.headers);
  headers.delete("host");

  const init: RequestInit = {
    method: req.method,
    headers,
    redirect: "manual",
  };

  if (req.method !== "GET" && req.method !== "HEAD") {
    init.body = await req.arrayBuffer();
  }

  try {
    const upstream = binding
      ? await binding.fetch(targetUrl, init)
      : await fetch(targetUrl, init);

    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: upstream.headers,
    });
  } catch {
    return Response.json(
      {
        error: {
          code: "BAD_GATEWAY",
          message: "Upstream API is temporarily unavailable.",
        },
      },
      { status: 502 }
    );
  }
}

export const GET = proxyToApi;
export const POST = proxyToApi;
export const PATCH = proxyToApi;
export const PUT = proxyToApi;
export const DELETE = proxyToApi;
