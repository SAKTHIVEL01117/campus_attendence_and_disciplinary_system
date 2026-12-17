import type { Env } from "../types";

export function getAttendanceD1(
  env: Env,
  academicYear = "2026-27"
): D1Database {
  const map: Record<string, D1Database | undefined> = {
    "2026-27": env.ATT_2026,
  };
  return map[academicYear] ?? env.ATT_2026;
}
