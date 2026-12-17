import { z } from "zod";
import { Hono } from "hono";
import { setCookie, deleteCookie } from "hono/cookie";
import { createCoreDb } from "@campus/db";
import {
  ChangePasswordInputSchema,
  LoginInputSchema,
  TotpVerifyInputSchema,
} from "@campus/shared";
import { AppError, ok, parseJsonBody } from "../../lib/errors";
import { requireAuth, SESSION_COOKIE_NAME } from "../../middleware/auth";
import type { AppEnv } from "../../types";
import { revokeSessionByHash } from "./repo";
import * as service from "./service";

const TotpSetupInputSchema = z.object({
  currentCode: z.string().regex(/^\d{6}$/).optional(),
});

const TotpConfirmInputSchema = z.object({
  setupToken: z.string().min(10),
  code: z.string().regex(/^\d{6}$/, "Enter a 6-digit code"),
});

export const authRoutes = new Hono<AppEnv>();

function setSessionCookie(
  c: Parameters<typeof setCookie>[0],
  token: string,
  envName: string
) {
  setCookie(c, SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: envName !== "local" && envName !== "test",
    sameSite: "Lax",
    path: "/",
    maxAge: 8 * 60 * 60,
  });
}

authRoutes.post("/auth/login", async (c) => {
  const parsed = LoginInputSchema.safeParse(await parseJsonBody(c));
  if (!parsed.success) {
    throw new AppError(
      422,
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid login input."
    );
  }

  const db = createCoreDb(c.env.DB);
  const result = await service.login(db, {
    ...parsed.data,
    turnstileSecret: c.env.TURNSTILE_SECRET,
    totpKeyHex: c.env.TOTP_ENCRYPTION_KEY,
    ip: c.req.header("cf-connecting-ip") ?? null,
  });

  if (!result.requiresTotp && parsed.data.platform === "web") {
    setSessionCookie(c, result.token, c.env.ENVIRONMENT);
    return ok(c, {
      requiresTotp: false,
      mustChangePassword: result.mustChangePassword,
      totpSetupRequired: result.totpSetupRequired,
      user: result.user,
    });
  }

  return ok(c, result);
});

authRoutes.post("/auth/totp", async (c) => {
  const parsed = TotpVerifyInputSchema.safeParse(await parseJsonBody(c));
  if (!parsed.success) {
    throw new AppError(
      422,
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid TOTP input."
    );
  }
  if (!c.env.TOTP_ENCRYPTION_KEY) {
    throw new AppError(500, "CONFIG_ERROR", "TOTP key is not configured.");
  }

  const db = createCoreDb(c.env.DB);
  const result = await service.verifyTotpLogin(db, {
    challengeToken: parsed.data.challengeToken,
    code: parsed.data.code,
    totpKeyHex: c.env.TOTP_ENCRYPTION_KEY,
    ip: c.req.header("cf-connecting-ip") ?? null,
  });

  if (result.platform === "web") {
    setSessionCookie(c, result.token, c.env.ENVIRONMENT);
    return ok(c, {
      mustChangePassword: result.mustChangePassword,
      user: result.user,
    });
  }

  return ok(c, {
    mustChangePassword: result.mustChangePassword,
    user: result.user,
    token: result.token,
    expiresAt: result.expiresAt,
  });
});

authRoutes.post("/auth/totp/setup", requireAuth, async (c) => {
  if (!c.env.TOTP_ENCRYPTION_KEY) {
    throw new AppError(500, "CONFIG_ERROR", "TOTP key is not configured.");
  }
  const raw = await parseJsonBody(c).catch(() => ({}));
  const parsed = TotpSetupInputSchema.safeParse(raw);
  const user = c.get("user");
  const db = createCoreDb(c.env.DB);
  const result = await service.setupTotp(
    db,
    user.id,
    user.loginId,
    c.env.TOTP_ENCRYPTION_KEY,
    parsed.success ? parsed.data.currentCode : undefined
  );
  return ok(c, result);
});

authRoutes.post("/auth/totp/confirm", requireAuth, async (c) => {
  if (!c.env.TOTP_ENCRYPTION_KEY) {
    throw new AppError(500, "CONFIG_ERROR", "TOTP key is not configured.");
  }
  const parsed = TotpConfirmInputSchema.safeParse(await parseJsonBody(c));
  if (!parsed.success) {
    throw new AppError(
      422,
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid TOTP confirmation."
    );
  }
  const user = c.get("user");
  const db = createCoreDb(c.env.DB);
  const result = await service.confirmTotpSetup(db, {
    userId: user.id,
    setupToken: parsed.data.setupToken,
    code: parsed.data.code,
    totpKeyHex: c.env.TOTP_ENCRYPTION_KEY,
    ip: c.req.header("cf-connecting-ip") ?? null,
  });
  return ok(c, result);
});

authRoutes.post("/auth/change-password", requireAuth, async (c) => {
  const parsed = ChangePasswordInputSchema.safeParse(await parseJsonBody(c));
  if (!parsed.success) {
    throw new AppError(
      422,
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid password."
    );
  }
  const user = c.get("user");
  const db = createCoreDb(c.env.DB);
  const result = await service.changePassword(db, {
    userId: user.id,
    currentPassword: parsed.data.currentPassword,
    newPassword: parsed.data.newPassword,
    currentSessionTokenHash: user.sessionTokenHash,
    ip: c.req.header("cf-connecting-ip") ?? null,
  });
  return ok(c, result);
});

authRoutes.post("/auth/logout", requireAuth, async (c) => {
  const user = c.get("user");
  const db = createCoreDb(c.env.DB);
  await revokeSessionByHash(db, user.sessionTokenHash);
  deleteCookie(c, SESSION_COOKIE_NAME, { path: "/" });
  return ok(c, { loggedOut: true });
});

authRoutes.get("/me", requireAuth, (c) => {
  const user = c.get("user");
  return ok(c, {
    id: user.id,
    loginId: user.loginId,
    name: user.name,
    email: user.email,
    role: user.role,
    campusId: user.campusId,
    departmentId: user.departmentId,
    mustChangePassword: user.mustChangePassword,
    hasTotp: user.hasTotp,
    permissions: service.buildPermissionsMap(user.role),
  });
});
