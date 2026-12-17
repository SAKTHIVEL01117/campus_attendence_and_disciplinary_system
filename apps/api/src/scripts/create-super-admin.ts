import { execFileSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { nowUtcIso, uuidv7 } from "@campus/shared";
import { encryptTotpSecret, generateTotpSecret, hashPassword } from "../lib/crypto";

function escapeSql(val: string): string {
  return val.replace(/'/g, "''");
}

function getSuperAdminCount(dbName: string, remote: boolean): number | null {
  try {
    const args = [
      "d1",
      "execute",
      dbName,
      remote ? "--remote" : "--local",
      "--json",
      "--command",
      "SELECT COUNT(*) AS cnt FROM user_roles WHERE role = 'super_admin';",
    ];
    const raw = execFileSync("wrangler", args, { encoding: "utf8" });
    const parsed = JSON.parse(raw) as Array<{ results?: Array<{ cnt?: number }> }>;
    return parsed[0]?.results?.[0]?.cnt ?? null;
  } catch {
    return null;
  }
}

/**
 * Generates SQL (and optionally enforces 2–3 super admins against D1) to create a super_admin.
 */
async function main() {
  const dbName = process.env.D1_DB_NAME ?? "campus-core-local";
  const remote = process.argv.includes("--remote");
  const currentCount = getSuperAdminCount(dbName, remote);
  if (currentCount !== null && currentCount >= 3) {
    console.error(
      `REFUSING TO CREATE: ${currentCount} super_admin accounts already exist (maximum 3 allowed).`
    );
    process.exit(1);
  }

  const rl = createInterface({ input, output });
  try {
    const loginId = (await rl.question("Super admin login ID (e.g. A0001): ")).trim();
    const name = (await rl.question("Full name: ")).trim();
    const password = (await rl.question("Password (min 12 chars): ")).trim();

    if (!loginId || !name || password.length < 12) {
      console.error("Invalid input: loginId, name, and 12+ char password are required.");
      process.exit(1);
    }

    const hash = await hashPassword(password);
    const totpKey = process.env.TOTP_ENCRYPTION_KEY;
    const totpSecret = totpKey ? generateTotpSecret() : null;
    const totpEnc =
      totpSecret && totpKey ? await encryptTotpSecret(totpSecret, totpKey) : null;

    const userId = uuidv7();
    const roleId = uuidv7();
    const now = nowUtcIso();

    console.log("\n-- Apply via wrangler d1 execute --");
    if (currentCount !== null) {
      console.log(`-- Current super_admin count in ${dbName}: ${currentCount} (target: 2-3)`);
    }
    console.log(
      `INSERT INTO users (id, login_id, name, password_hash, totp_secret_enc, must_change_password, status, created_at) VALUES ('${userId}', '${escapeSql(loginId)}', '${escapeSql(name)}', '${escapeSql(hash)}', ${totpEnc ? `'${escapeSql(totpEnc)}'` : "NULL"}, 0, 'active', '${now}');`
    );
    console.log(
      `INSERT INTO user_roles (id, user_id, role, campus_id, department_id) VALUES ('${roleId}', '${userId}', 'super_admin', NULL, NULL);`
    );
    if (totpSecret) {
      console.log(`\n-- TOTP Secret (scan in authenticator): ${totpSecret}`);
    }
  } finally {
    rl.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
