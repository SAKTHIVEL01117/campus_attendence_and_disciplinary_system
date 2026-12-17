import { Hono } from "hono";
import { eq } from "drizzle-orm";
import {
  createCoreDb,
  departments,
  issueEvidence,
  issues,
  students,
} from "@campus/db";
import { nowUtcIso, uuidv7 } from "@campus/shared";
import { AppError, ok } from "../../lib/errors";
import { requireAuth } from "../../middleware/auth";
import type { AppEnv } from "../../types";
import { writeAuditLog } from "../audit/repo";

export const evidenceRoutes = new Hono<AppEnv>();

const MAX_BYTES = 5 * 1024 * 1024;

function detectImageType(bytes: Uint8Array): "image/jpeg" | "image/png" | null {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  return null;
}

async function sha256BytesHex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes.buffer as ArrayBuffer);
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0")
  ).join("");
}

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
  const rawFile = formData.get("file") as unknown;
  if (
    !rawFile ||
    typeof rawFile !== "object" ||
    !("arrayBuffer" in rawFile) ||
    typeof (rawFile as { arrayBuffer: unknown }).arrayBuffer !== "function"
  ) {
    throw new AppError(422, "VALIDATION_ERROR", "Image file is required.");
  }
  const file = rawFile as { size: number; arrayBuffer: () => Promise<ArrayBuffer> };
  if (file.size > MAX_BYTES) {
    throw new AppError(422, "FILE_TOO_LARGE", "Evidence photo must be 5 MB or less.");
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = detectImageType(bytes);
  if (!mime) {
    throw new AppError(422, "INVALID_FILE_TYPE", "Only JPEG or PNG images are allowed.");
  }

  const sha256 = await sha256BytesHex(bytes);
  const ext = mime === "image/png" ? "png" : "jpg";
  const objectKey = `evidence/${uuidv7()}.${ext}`;

  await c.env.FILES.put(objectKey, bytes, {
    httpMetadata: { contentType: mime },
  });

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
    .where(eq(issueEvidence.id, c.req.param("id")))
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

  const obj = await c.env.FILES.get(row.evidence.objectKey);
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
