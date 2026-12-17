import { Hono } from "hono";
import { and, desc, eq, gt, isNull, lt } from "drizzle-orm";
import {
  cardCustody,
  createCoreDb,
  departments,
  idCards,
  issues,
  sections,
  settings,
  students,
} from "@campus/db";
import {
  addWorkingDays,
  CursorQuerySchema,
  HoldCardInputSchema,
  LinkCardInputSchema,
  nowUtcIso,
  ReleaseCardInputSchema,
  UpdateCardInputSchema,
  uuidv7,
} from "@campus/shared";
import { AppError, decodeCursor, encodeCursor, ok, okList, parseJsonBody } from "../../lib/errors";
import { requireAuth } from "../../middleware/auth";
import { idempotencyMiddleware } from "../../middleware/idempotency";
import { requirePermission } from "../../middleware/permissions";
import type { AppEnv } from "../../types";
import { writeAuditLog } from "../audit/repo";

export const cardsRoutes = new Hono<AppEnv>();

cardsRoutes.use("/cards*", requireAuth, idempotencyMiddleware);

cardsRoutes.get(
  "/cards",
  requirePermission("manage_students_cards"),
  async (c) => {
    const queryParsed = CursorQuerySchema.safeParse(c.req.query());
    if (!queryParsed.success) {
      throw new AppError(422, "VALIDATION_ERROR", "Invalid pagination query.");
    }
    const { cursor, direction, limit } = queryParsed.data;
    const decoded = decodeCursor(cursor);
    const actor = c.get("user");
    const scope = c.get("scope");
    const db = createCoreDb(c.env.DB);

    const conditions = [];
    if (scope === "campus") {
      if (!actor.campusId) throw new AppError(403, "FORBIDDEN", "No campus scope.");
      conditions.push(eq(departments.campusId, actor.campusId));
    }
    if (decoded) {
      conditions.push(
        direction === "next" ? lt(idCards.id, decoded.id) : gt(idCards.id, decoded.id)
      );
    }

    const rows = await db
      .select({
        id: idCards.id,
        studentId: idCards.studentId,
        registerNo: students.registerNo,
        studentName: students.name,
        barcodeValue: idCards.barcodeValue,
        status: idCards.status,
        issuedAt: idCards.issuedAt,
      })
      .from(idCards)
      .innerJoin(students, eq(idCards.studentId, students.id))
      .innerJoin(sections, eq(students.sectionId, sections.id))
      .innerJoin(departments, eq(sections.departmentId, departments.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(idCards.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const items = rows.slice(0, limit);
    return okList(c, items, {
      nextCursor:
        hasMore && items.length > 0
          ? encodeCursor({ id: items[items.length - 1]!.id })
          : null,
      prevCursor:
        decoded && items.length > 0 ? encodeCursor({ id: items[0]!.id }) : null,
      limit,
    });
  }
);

cardsRoutes.post(
  "/cards",
  requirePermission("manage_students_cards"),
  async (c) => {
    const parsed = LinkCardInputSchema.safeParse(await parseJsonBody(c));
    if (!parsed.success) {
      throw new AppError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid card.");
    }
    const actor = c.get("user");
    const scope = c.get("scope");
    const db = createCoreDb(c.env.DB);

    const [student] = await db
      .select({ id: students.id, campusId: departments.campusId })
      .from(students)
      .innerJoin(sections, eq(students.sectionId, sections.id))
      .innerJoin(departments, eq(sections.departmentId, departments.id))
      .where(eq(students.id, parsed.data.studentId))
      .limit(1);

    if (!student) throw new AppError(404, "NOT_FOUND", "Student not found.");
    if (scope === "campus" && student.campusId !== actor.campusId) {
      throw new AppError(403, "FORBIDDEN", "Cannot link card outside your campus.");
    }

    const id = uuidv7();
    const now = nowUtcIso();
    try {
      await db.insert(idCards).values({
        id,
        studentId: parsed.data.studentId,
        barcodeValue: parsed.data.barcodeValue,
        status: "active",
        issuedAt: now,
      });
    } catch {
      throw new AppError(
        409,
        "CARD_ALREADY_ACTIVE",
        "Student already has an active/held card or barcode is already in use."
      );
    }

    await writeAuditLog(db, {
      actorId: actor.id,
      action: "cards.linked",
      entity: "id_cards",
      entityId: id,
    });

    return ok(
      c,
      { id, studentId: parsed.data.studentId, barcodeValue: parsed.data.barcodeValue, status: "active", issuedAt: now },
      201
    );
  }
);

cardsRoutes.patch(
  "/cards/:id",
  requirePermission("manage_students_cards"),
  async (c) => {
    const parsed = UpdateCardInputSchema.safeParse(await parseJsonBody(c));
    if (!parsed.success) {
      throw new AppError(422, "VALIDATION_ERROR", "Invalid card update.");
    }
    const cardId = c.req.param("id");
    const actor = c.get("user");
    const scope = c.get("scope");
    const db = createCoreDb(c.env.DB);

    const [existing] = await db
      .select({
        id: idCards.id,
        campusId: departments.campusId,
      })
      .from(idCards)
      .innerJoin(students, eq(idCards.studentId, students.id))
      .innerJoin(sections, eq(students.sectionId, sections.id))
      .innerJoin(departments, eq(sections.departmentId, departments.id))
      .where(eq(idCards.id, cardId))
      .limit(1);

    if (!existing) throw new AppError(404, "NOT_FOUND", "Card not found.");
    if (scope === "campus" && existing.campusId !== actor.campusId) {
      throw new AppError(403, "FORBIDDEN", "Cannot modify card outside your campus.");
    }

    try {
      await db
        .update(idCards)
        .set({
          ...(parsed.data.status ? { status: parsed.data.status } : {}),
          ...(parsed.data.barcodeValue
            ? { barcodeValue: parsed.data.barcodeValue }
            : {}),
        })
        .where(eq(idCards.id, cardId));
    } catch {
      throw new AppError(409, "CONFLICT", "Card constraint conflict.");
    }

    await writeAuditLog(db, {
      actorId: actor.id,
      action: "cards.updated",
      entity: "id_cards",
      entityId: cardId,
      reason: parsed.data.reason ?? null,
    });

    return ok(c, { id: cardId, updated: true });
  }
);

cardsRoutes.get(
  "/cards/held",
  requirePermission("hold_release_card"),
  async (c) => {
    const queryParsed = CursorQuerySchema.safeParse(c.req.query());
    if (!queryParsed.success) {
      throw new AppError(422, "VALIDATION_ERROR", "Invalid pagination query.");
    }
    const { cursor, direction, limit } = queryParsed.data;
    const decoded = decodeCursor(cursor);
    const actor = c.get("user");
    const scope = c.get("scope");
    const db = createCoreDb(c.env.DB);

    const conditions = [isNull(cardCustody.releasedAt)];
    if (scope === "campus" && actor.campusId) {
      conditions.push(eq(departments.campusId, actor.campusId));
    } else if (scope === "dept" && actor.departmentId) {
      conditions.push(eq(departments.id, actor.departmentId));
    }
    if (decoded) {
      conditions.push(
        direction === "next"
          ? lt(cardCustody.id, decoded.id)
          : gt(cardCustody.id, decoded.id)
      );
    }

    const rows = await db
      .select({
        custodyId: cardCustody.id,
        cardId: idCards.id,
        issueId: cardCustody.issueId,
        registerNo: students.registerNo,
        sectionName: sections.name,
        heldAt: cardCustody.heldAt,
        dueAt: cardCustody.dueAt,
      })
      .from(cardCustody)
      .innerJoin(idCards, eq(cardCustody.cardId, idCards.id))
      .innerJoin(students, eq(idCards.studentId, students.id))
      .innerJoin(sections, eq(students.sectionId, sections.id))
      .innerJoin(departments, eq(sections.departmentId, departments.id))
      .where(and(...conditions))
      .orderBy(desc(cardCustody.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const items = rows.slice(0, limit);
    return okList(c, items, {
      nextCursor:
        hasMore && items.length > 0
          ? encodeCursor({ id: items[items.length - 1]!.custodyId })
          : null,
      prevCursor:
        decoded && items.length > 0
          ? encodeCursor({ id: items[0]!.custodyId })
          : null,
      limit,
    });
  }
);

cardsRoutes.post(
  "/cards/:id/hold",
  requirePermission("hold_release_card"),
  async (c) => {
    const parsed = HoldCardInputSchema.safeParse(await parseJsonBody(c));
    if (!parsed.success) {
      throw new AppError(
        422,
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Invalid hold input."
      );
    }
    const cardId = c.req.param("id");
    const actor = c.get("user");
    const scope = c.get("scope");
    const db = createCoreDb(c.env.DB);

    const [card] = await db
      .select({
        id: idCards.id,
        studentId: idCards.studentId,
        status: idCards.status,
        campusId: departments.campusId,
        departmentId: departments.id,
      })
      .from(idCards)
      .innerJoin(students, eq(idCards.studentId, students.id))
      .innerJoin(sections, eq(students.sectionId, sections.id))
      .innerJoin(departments, eq(sections.departmentId, departments.id))
      .where(eq(idCards.id, cardId))
      .limit(1);

    if (!card) throw new AppError(404, "NOT_FOUND", "Card not found.");
    if (scope === "campus" && card.campusId !== actor.campusId) {
      throw new AppError(403, "FORBIDDEN", "Cannot hold card outside your campus.");
    }
    if (scope === "dept" && card.departmentId !== actor.departmentId) {
      throw new AppError(403, "FORBIDDEN", "Cannot hold card outside your department.");
    }
    if (card.status === "blocked" || card.status === "lost") {
      throw new AppError(409, "CARD_UNHOLDABLE", "Blocked or lost cards cannot be held.");
    }

    const [issueRow] = await db
      .select({ id: issues.id, studentId: issues.studentId })
      .from(issues)
      .where(eq(issues.id, parsed.data.issueId))
      .limit(1);
    if (!issueRow) {
      throw new AppError(404, "NOT_FOUND", "Linked issue not found.");
    }
    if (issueRow.studentId !== card.studentId) {
      throw new AppError(409, "ISSUE_STUDENT_MISMATCH", "Issue does not belong to this card's student.");
    }

    const [maxSetting] = await db
      .select({ value: settings.value })
      .from(settings)
      .where(eq(settings.key, "card_hold_max_working_days"))
      .limit(1);
    const maxDays = Number(maxSetting?.value ?? "3") || 3;
    const days = Math.min(parsed.data.workingDays, maxDays);

    const now = nowUtcIso();
    const dueAt = addWorkingDays(now, days);
    const custodyId = uuidv7();

    try {
      await db.batch([
        db.update(idCards).set({ status: "held" }).where(eq(idCards.id, cardId)),
        db.insert(cardCustody).values({
          id: custodyId,
          cardId,
          issueId: parsed.data.issueId,
          heldBy: actor.id,
          heldAt: now,
          dueAt,
        }),
      ]);
    } catch {
      throw new AppError(409, "CARD_ALREADY_HELD", "This card already has an open hold.");
    }

    await writeAuditLog(db, {
      actorId: actor.id,
      action: "cards.held",
      entity: "card_custody",
      entityId: custodyId,
      reason: parsed.data.reason,
    });

    return ok(c, { id: custodyId, cardId, status: "held", dueAt }, 201);
  }
);

cardsRoutes.post(
  "/cards/:id/release",
  requirePermission("hold_release_card"),
  async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const parsed = ReleaseCardInputSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError(422, "VALIDATION_ERROR", "Invalid release input.");
    }

    const cardId = c.req.param("id");
    const actor = c.get("user");
    const scope = c.get("scope");
    const db = createCoreDb(c.env.DB);

    const [openHold] = await db
      .select({
        custodyId: cardCustody.id,
        campusId: departments.campusId,
        departmentId: departments.id,
      })
      .from(cardCustody)
      .innerJoin(idCards, eq(cardCustody.cardId, idCards.id))
      .innerJoin(students, eq(idCards.studentId, students.id))
      .innerJoin(sections, eq(students.sectionId, sections.id))
      .innerJoin(departments, eq(sections.departmentId, departments.id))
      .where(and(eq(cardCustody.cardId, cardId), isNull(cardCustody.releasedAt)))
      .limit(1);

    if (!openHold) throw new AppError(404, "NOT_FOUND", "No open hold found for this card.");
    if (scope === "campus" && openHold.campusId !== actor.campusId) {
      throw new AppError(403, "FORBIDDEN", "Outside your campus scope.");
    }
    if (scope === "dept" && openHold.departmentId !== actor.departmentId) {
      throw new AppError(403, "FORBIDDEN", "Outside your department scope.");
    }

    const now = nowUtcIso();
    await db.batch([
      db
        .update(cardCustody)
        .set({ releasedBy: actor.id, releasedAt: now })
        .where(eq(cardCustody.id, openHold.custodyId)),
      db.update(idCards).set({ status: "active" }).where(eq(idCards.id, cardId)),
    ]);

    await writeAuditLog(db, {
      actorId: actor.id,
      action: "cards.released",
      entity: "card_custody",
      entityId: openHold.custodyId,
      reason: parsed.data.reason ?? null,
    });

    return ok(c, { custodyId: openHold.custodyId, cardId, status: "active", releasedAt: now });
  }
);
