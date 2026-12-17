import { Hono } from "hono";
import { and, eq } from "drizzle-orm";
import {
  createCoreDb,
  departments,
  idCards,
  sections,
  students,
} from "@campus/db";
import { VerifyPassInputSchema } from "@campus/shared";
import { signHmacToken, verifyHmacToken } from "../../lib/crypto";
import { AppError, ok, parseJsonBody } from "../../lib/errors";
import { requireAuth } from "../../middleware/auth";
import type { AppEnv } from "../../types";

export const passesRoutes = new Hono<AppEnv>();

passesRoutes.use("/passes*", requireAuth);

interface PassPayload {
  sub: string;
  cardId: string;
  campusId: string;
  iat: number;
  exp: number;
}

passesRoutes.post("/passes", async (c) => {
  const user = c.get("user");
  if (user.role !== "student") {
    throw new AppError(403, "FORBIDDEN", "Only students can request a temporary pass.");
  }
  if (!c.env.PASS_SIGNING_KEY) {
    throw new AppError(500, "CONFIG_ERROR", "Pass signing key is not configured.");
  }

  const db = createCoreDb(c.env.DB);
  const [row] = await db
    .select({
      studentId: students.id,
      cardId: idCards.id,
      cardStatus: idCards.status,
      campusId: departments.campusId,
    })
    .from(students)
    .innerJoin(sections, eq(students.sectionId, sections.id))
    .innerJoin(departments, eq(sections.departmentId, departments.id))
    .innerJoin(idCards, eq(idCards.studentId, students.id))
    .where(and(eq(students.userId, user.id), eq(idCards.status, "held")))
    .limit(1);

  if (!row) {
    throw new AppError(409, "NO_HELD_CARD", "A temporary pass is only issued while your ID card is held.");
  }

  const iat = Date.now();
  const exp = iat + 60 * 1000;
  const token = await signHmacToken(
    {
      sub: row.studentId,
      cardId: row.cardId,
      campusId: row.campusId,
      iat,
      exp,
    },
    c.env.PASS_SIGNING_KEY
  );

  return ok(c, {
    token,
    expiresAt: new Date(exp).toISOString(),
    ttlSeconds: 60,
  });
});

passesRoutes.post("/passes/verify", async (c) => {
  const user = c.get("user");
  if (
    user.role !== "security" &&
    user.role !== "staff" &&
    user.role !== "hod" &&
    user.role !== "campus_admin" &&
    user.role !== "super_admin"
  ) {
    throw new AppError(403, "FORBIDDEN", "Not allowed to verify passes.");
  }
  if (!c.env.PASS_SIGNING_KEY) {
    throw new AppError(500, "CONFIG_ERROR", "Pass signing key is not configured.");
  }

  const parsed = VerifyPassInputSchema.safeParse(await parseJsonBody(c));
  if (!parsed.success) {
    throw new AppError(422, "VALIDATION_ERROR", "Pass token is required.");
  }

  const payload = await verifyHmacToken<PassPayload>(
    parsed.data.token,
    c.env.PASS_SIGNING_KEY
  );

  if (!payload) {
    return ok(c, { valid: false, reason: "Invalid pass" });
  }
  if (payload.exp <= Date.now()) {
    return ok(c, { valid: false, reason: "Expired" });
  }
  if (user.role !== "super_admin" && user.campusId !== payload.campusId) {
    throw new AppError(403, "FORBIDDEN", "Pass belongs to another campus.");
  }

  const db = createCoreDb(c.env.DB);
  const [cardRow] = await db
    .select({
      studentId: students.id,
      name: students.name,
      photoKey: students.photoKey,
      cardStatus: idCards.status,
    })
    .from(idCards)
    .innerJoin(students, eq(idCards.studentId, students.id))
    .where(eq(idCards.id, payload.cardId))
    .limit(1);

  if (!cardRow || (cardRow.cardStatus !== "held" && cardRow.cardStatus !== "active")) {
    return ok(c, { valid: false, reason: "Blocked" });
  }

  return ok(c, {
    valid: true,
    studentId: cardRow.studentId,
    name: cardRow.name,
    photoKey: cardRow.photoKey,
    validUntil: new Date(payload.exp).toISOString(),
  });
});
