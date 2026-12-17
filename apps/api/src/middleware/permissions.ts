import type { MiddlewareHandler } from "hono";
import { getPermissionScope, type Permission } from "@campus/shared";
import { AppError } from "../lib/errors";
import type { AppEnv } from "../types";

export function requirePermission(
  permission: Permission
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const user = c.get("user");
    if (!user) {
      throw new AppError(401, "UNAUTHENTICATED", "Sign in required.");
    }
    const scope = getPermissionScope(user.role, permission);
    if (scope === "none") {
      throw new AppError(
        403,
        "FORBIDDEN",
        "You do not have permission to perform this action."
      );
    }
    c.set("scope", scope);
    return next();
  };
}
