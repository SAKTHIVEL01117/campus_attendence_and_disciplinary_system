import { drizzle } from "drizzle-orm/d1";
import * as coreSchema from "./schema/core";

export * from "./schema/core";

export function createCoreDb(d1: D1Database) {
  return drizzle(d1, { schema: coreSchema });
}

export type CoreDb = ReturnType<typeof createCoreDb>;
