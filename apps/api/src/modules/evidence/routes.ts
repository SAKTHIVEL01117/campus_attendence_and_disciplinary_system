import { Hono } from "hono";
import { eq, isNull, and } from "drizzle-orm";
import {
  createCoreDb,
  departments,
  issueEvidence,
  issues,
  students,
} from "@campus/db";
import { nowUtcIso, uuidv7 } from "@campus/shared";
import { getStorageAdapter, StorageError } from "@campus/storage";
import { AppError, ok } from "../../lib/errors";
import { parseValidatedImageUpload } from "../../lib/media";
import { requireAuth } from "../../middleware/auth";
import type { AppEnv } from "../../types";
import { writeAuditLog } from "../audit/repo";

export const evidenceRoutes = new Hono<AppEnv>();

evidenceRoutes.post("/issues/:id/evidence", requireAuth, async (c) => {
  const user = c.get("user");
  const db = createCoreDb(c.env.DB);
  const issueId = c.req.param("id");

  const [issueRow] = await db
    .select({
      id: issues.id,
      raisedBy: issues.raisedBy,
      departmentId: issues.departmentId,
      campusId: departments.campusId,
    })
    .from(issues)
    .innerJoin(departments, eq(issues.departmentId, departments.id))
    .where(eq(issues.id, issueId))
    .limit(1);

  if (!issueRow) throw new AppError(404, "NOT_FOUND", "Issue not found.");

  const canUpload =
    user.role === "super_admin" ||
    (user.role === "campus_admin" && issueRow.campusId === user.campusId) ||
    (user.role === "hod" && issueRow.departmentId === user.departmentId) ||
    issueRow.raisedBy === user.id;

  if (!canUpload) {
    throw new AppError(403, "FORBIDDEN", "Not allowed to upload evidence for this issue.");
  }

  const formData = await c.req.formData();
  const { bytes, mime, ext, sha256 } = await parseValidatedImageUpload(formData);

  const objectKey = `evidence/${uuidv7()}.${ext}`;
  const storage = getStorageAdapter(c.env);
  try {
    await storage.upload(objectKey, bytes, { contentType: mime, sha256 });
  } catch (err) {
    if (err instanceof StorageError) {
      throw new AppError(502, err.code, err.message);
    }
    throw err;
  }

  const id = uuidv7();
  const now = nowUtcIso();
  await db.insert(issueEvidence).values({
    id,
    issueId,
    objectKey,
    sha256,
    uploadedBy: user.id,
    uploadedAt: now,
  });

  await writeAuditLog(db, {
    actorId: user.id,
    action: "evidence.uploaded",
    entity: "issue_evidence",
    entityId: id,
  });

  return ok(c, { id, sha256, uploadedAt: now }, 201);
});

evidenceRoutes.get("/evidence/:id", requireAuth, async (c) => {
  const user = c.get("user");
  if (user.role === "management" || user.role === "security") {
    throw new AppError(403, "FORBIDDEN", "Not allowed to view evidence.");
  }

  const db = createCoreDb(c.env.DB);
  const [row] = await db
    .select({
      evidence: issueEvidence,
      raisedBy: issues.raisedBy,
      departmentId: issues.departmentId,
      campusId: departments.campusId,
      studentUserId: students.userId,
    })
    .from(issueEvidence)
    .innerJoin(issues, eq(issueEvidence.issueId, issues.id))
    .innerJoin(departments, eq(issues.departmentId, departments.id))
    .innerJoin(students, eq(issues.studentId, students.id))
    .where(and(eq(issueEvidence.id, c.req.param("id")), isNull(issueEvidence.purgedAt)))
    .limit(1);

  if (!row) throw new AppError(404, "NOT_FOUND", "Evidence not found.");

  const canView =
    user.role === "super_admin" ||
    (user.role === "campus_admin" && row.campusId === user.campusId) ||
    (user.role === "hod" && row.departmentId === user.departmentId) ||
    (user.role === "staff" && row.raisedBy === user.id) ||
    (user.role === "student" && row.studentUserId === user.id);

  if (!canView) {
    throw new AppError(403, "FORBIDDEN", "Cannot view evidence outside your scope.");
  }

  const storage = getStorageAdapter(c.env);
  if (c.req.query("mode") === "signed-url") {
    const signedUrl = await storage.getSignedDownloadUrl(row.evidence.objectKey, {
      expiresInSeconds: 120,
    });
    await writeAuditLog(db, {
      actorId: user.id,
      action: "evidence.viewed",
      entity: "issue_evidence",
      entityId: row.evidence.id,
    });
    return ok(c, { url: signedUrl, expiresInSeconds: 120 });
  }

  const obj = await storage.download(row.evidence.objectKey);
  if (!obj) {
    throw new AppError(404, "FILE_MISSING", "Evidence file not found in storage.");
  }

  await writeAuditLog(db, {
    actorId: user.id,
    action: "evidence.viewed",
    entity: "issue_evidence",
    entityId: row.evidence.id,
  });

  const contentType = row.evidence.objectKey.endsWith(".png")
    ? "image/png"
    : "image/jpeg";

  return new Response(obj.body, {
    headers: {
      "content-type": contentType,
      "cache-control": "no-store",
    },
  });
});

evidenceRoutes.delete("/evidence/:id", requireAuth, async (c) => {
  const user = c.get("user");
  if (
    user.role !== "super_admin" &&
    user.role !== "campus_admin" &&
    user.role !== "hod"
  ) {
    throw new AppError(403, "FORBIDDEN", "Not allowed to delete evidence.");
  }

  const db = createCoreDb(c.env.DB);
  const [row] = await db
    .select({
      evidence: issueEvidence,
      departmentId: issues.departmentId,
      campusId: departments.campusId,
    })
    .from(issueEvidence)
    .innerJoin(issues, eq(issueEvidence.issueId, issues.id))
    .innerJoin(departments, eq(issues.departmentId, departments.id))
    .where(and(eq(issueEvidence.id, c.req.param("id")), isNull(issueEvidence.purgedAt)))
    .limit(1);

  if (!row) throw new AppError(404, "NOT_FOUND", "Evidence not found.");

  if (user.role === "campus_admin" && row.campusId !== user.campusId) {
    throw new AppError(403, "FORBIDDEN", "Cannot delete evidence outside your campus.");
  }
  if (user.role === "hod" && row.departmentId !== user.departmentId) {
    throw new AppError(403, "FORBIDDEN", "Cannot delete evidence outside your department.");
  }

  const storage = getStorageAdapter(c.env);
  await storage.delete(row.evidence.objectKey);

  const now = nowUtcIso();
  await db
    .update(issueEvidence)
    .set({ purgedAt: now })
    .where(eq(issueEvidence.id, row.evidence.id));

  await writeAuditLog(db, {
    actorId: user.id,
    action: "evidence.deleted",
    entity: "issue_evidence",
    entityId: row.evidence.id,
  });

  return ok(c, { deleted: true, purgedAt: now });
});
