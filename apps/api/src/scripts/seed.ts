import { DEPARTMENTS, nowUtcIso, uuidv7 } from "@campus/shared";
import { hashPassword } from "../lib/crypto";

if (process.env.ENVIRONMENT === "production") {
  console.error("REFUSING TO RUN: seed script cannot run against production.");
  process.exit(1);
}

/**
 * Generates SQL for fake local/staging seed data.
 * Pipe to `wrangler d1 execute campus-core-local --local --file=...`
 */
async function main() {
  const now = nowUtcIso();
  const campusA = uuidv7();
  const campusB = uuidv7();
  const lines: string[] = [];

  lines.push(
    `INSERT OR IGNORE INTO campuses (id, code, name) VALUES ('${campusA}', 'CMA', 'Campus A'), ('${campusB}', 'CMB', 'Campus B');`
  );

  const deptMap: Record<string, string> = {
    CSE: "Computer Science",
    IT: "Information Technology",
    AIDS: "AI and Data Science",
    ECE: "Electronics",
    MECH: "Mechanical",
    AERO: "Aeronautical",
  };

  let cseSectionId = "";
  for (const campusId of [campusA, campusB]) {
    for (const code of DEPARTMENTS) {
      const deptId = uuidv7();
      lines.push(
        `INSERT OR IGNORE INTO departments (id, campus_id, code, name) VALUES ('${deptId}', '${campusId}', '${code}', '${deptMap[code]}');`
      );
      if (campusId === campusA && code === "CSE") {
        cseSectionId = uuidv7();
        lines.push(
          `INSERT OR IGNORE INTO sections (id, department_id, batch_year, name) VALUES ('${cseSectionId}', '${deptId}', 2024, 'III-A');`
        );
      }
    }
  }

  const adminPass = await hashPassword("DemoAdmin@2026!");
  const caId = uuidv7();
  lines.push(
    `INSERT OR IGNORE INTO users (id, login_id, name, password_hash, must_change_password, status, created_at) VALUES ('${caId}', 'C0101', 'N. Revathi', '${adminPass}', 0, 'active', '${now}');`
  );
  lines.push(
    `INSERT OR IGNORE INTO user_roles (id, user_id, role, campus_id, department_id) VALUES ('${uuidv7()}', '${caId}', 'campus_admin', '${campusA}', NULL);`
  );

  lines.push(
    `INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES ('late_after_minutes', '10', '${now}'), ('card_hold_max_working_days', '3', '${now}'), ('attendance_threshold_pct', '75', '${now}');`
  );

  console.log(lines.join("\n"));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
