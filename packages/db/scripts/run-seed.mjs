import { randomBytes, scrypt } from "node:crypto";

if (process.env.ENVIRONMENT === "production") {
  console.error("REFUSING TO RUN: seed script cannot run against production.");
  process.exit(1);
}

function uuidv7() {
  const bytes = randomBytes(16);
  const now = BigInt(Date.now());
  bytes[0] = Number((now >> 40n) & 0xffn);
  bytes[1] = Number((now >> 32n) & 0xffn);
  bytes[2] = Number((now >> 24n) & 0xffn);
  bytes[3] = Number((now >> 16n) & 0xffn);
  bytes[4] = Number((now >> 8n) & 0xffn);
  bytes[5] = Number(now & 0xffn);
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function hashPassword(password) {
  const salt = randomBytes(16);
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, { N: 16384, r: 8, p: 5, maxmem: 64 * 1024 * 1024 }, (err, derived) => {
      if (err) reject(err);
      else resolve(`scrypt$16384$8$5$${salt.toString("hex")}$${derived.toString("hex")}`);
    });
  });
}

const now = new Date().toISOString();
const campusA = uuidv7();
const campusB = uuidv7();
const lines = [
  `INSERT OR IGNORE INTO campuses (id, code, name) VALUES ('${campusA}', 'CMA', 'Campus A'), ('${campusB}', 'CMB', 'Campus B');`,
];

const deptMap = {
  CSE: "Computer Science",
  IT: "Information Technology",
  AIDS: "AI and Data Science",
  ECE: "Electronics",
  MECH: "Mechanical",
  AERO: "Aeronautical",
};

for (const campusId of [campusA, campusB]) {
  for (const [code, name] of Object.entries(deptMap)) {
    const deptId = uuidv7();
    lines.push(
      `INSERT OR IGNORE INTO departments (id, campus_id, code, name) VALUES ('${deptId}', '${campusId}', '${code}', '${name}');`
    );
    if (campusId === campusA && code === "CSE") {
      lines.push(
        `INSERT OR IGNORE INTO sections (id, department_id, batch_year, name) VALUES ('${uuidv7()}', '${deptId}', 2024, 'III-A');`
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
