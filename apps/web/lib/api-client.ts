import type { PaginationMeta } from "@campus/shared";

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly requestId: string
  ) {
    super(message);
  }
}

export async function apiFetch<T>(
  path: string,
  init?: RequestInit
): Promise<{ data: T; pagination?: PaginationMeta; requestId: string }> {
  const res = await fetch(`/api/v1${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "content-type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  const json = (await res.json()) as {
    data?: T;
    pagination?: PaginationMeta;
    requestId?: string;
    error?: { code: string; message: string; requestId: string };
  };

  if (!res.ok || json.error) {
    throw new ApiClientError(
      res.status,
      json.error?.code ?? "REQUEST_FAILED",
      json.error?.message ?? "Request failed.",
      json.error?.requestId ?? json.requestId ?? "unknown"
    );
  }

  return {
    data: json.data as T,
    pagination: json.pagination,
    requestId: json.requestId ?? "",
  };
}
