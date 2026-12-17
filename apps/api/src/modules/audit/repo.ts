import { auditLog, type CoreDb } from "@campus/db";
import { nowUtcIso, uuidv7 } from "@campus/shared";

export interface AuditEntryInput {
  actorId: string;
  action: string;
  entity: string;
  entityId?: string | null;
  reason?: string | null;
  ip?: string | null;
}

export async function writeAuditLog(
  db: CoreDb,
  entry: AuditEntryInput
): Promise<void> {
  await db.insert(auditLog).values({
    id: uuidv7(),
    actorId: entry.actorId,
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId ?? null,
    reason: entry.reason ?? null,
    ip: entry.ip ?? null,
    createdAt: nowUtcIso(),
  });
}
