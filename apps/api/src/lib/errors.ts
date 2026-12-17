import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { PaginationMeta } from "@campus/shared";

export class AppError extends Error {
  constructor(
    public readonly status: ContentfulStatusCode,
    public readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export async function parseJsonBody(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw new AppError(422, "INVALID_JSON", "Malformed JSON request body.");
  }
}

export function ok<T>(
  c: Context,
  data: T,
  status: ContentfulStatusCode = 200
) {
  return c.json(
    {
      data,
      requestId: c.get("requestId") as string,
    },
    status
  );
}

export function okList<T>(
  c: Context,
  data: T[],
  pagination: PaginationMeta
) {
  return c.json({
    data,
    pagination,
    requestId: c.get("requestId") as string,
  });
}

export interface CursorPayload {
  id: string;
  sortKey?: string;
}

export function encodeCursor(payload: CursorPayload): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

export function decodeCursor(cursor?: string): CursorPayload | null {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(cursor, "base64url").toString("utf8")
    ) as CursorPayload;
    return typeof parsed.id === "string" ? parsed : null;
  } catch {
    return null;
  }
}
