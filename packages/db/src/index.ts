import { drizzle } from "drizzle-orm/d1";
import * as coreSchema from "./schema/core";
import * as attendanceSchema from "./schema/attendance";

export * from "./schema/core";
export * from "./schema/attendance";

export function createCoreDb(d1: D1Database) {
  return drizzle(d1, { schema: coreSchema });
}

export function createAttendanceDb(d1: D1Database) {
  return drizzle(d1, { schema: attendanceSchema });
}

export type CoreDb = ReturnType<typeof createCoreDb>;
export type AttendanceDb = ReturnType<typeof createAttendanceDb>;
