import type { MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import { AppError } from "../lib/errors";
import type { AppEnv } from "../types";

const WRITE_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);

/**
 * Rejects cross-origin cookie-authenticated writes.
 */
export const originCheck: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!WRITE_METHODS.has(c.req.method)) {
    return next();
  }
  const hasBearer = /^Bearer\s+/i.test(c.req.header("authorization") ?? "");
  if (hasBearer) {
    return next();
  }

  const allowed = c.env.APP_ORIGIN ?? "http://localhost:3000";
  const origin = c.req.header("origin");
  if (origin) {
    if (origin !== allowed) {
      throw new AppError(403, "ORIGIN_FORBIDDEN", "Invalid request origin.");
    }
    return next();
  }

  const hasSessionCookie = Boolean(getCookie(c, "campus_session"));
  if (hasSessionCookie && c.env.ENVIRONMENT !== "test") {
    const referer = c.req.header("referer");
    let refererOrigin: string | null = null;
    if (referer) {
      try {
        refererOrigin = new URL(referer).origin;
      } catch {
        refererOrigin = null;
      }
    }
    if (refererOrigin !== allowed) {
      throw new AppError(403, "ORIGIN_FORBIDDEN", "Request origin header is required.");
    }
  }
  return next();
};
