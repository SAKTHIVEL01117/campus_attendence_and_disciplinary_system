import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

const spec = {
  openapi: "3.1.0",
  info: {
    title: "Campus Attendance and Discipline System API",
    version: "1.0.0",
  },
  servers: [{ url: "/api/v1" }],
  paths: {
    "/health": { get: { summary: "Health check" } },
    "/auth/login": { post: { summary: "Sign in" } },
    "/auth/totp": { post: { summary: "Verify TOTP login" } },
    "/auth/totp/setup": { post: { summary: "Begin TOTP setup" } },
    "/auth/totp/confirm": { post: { summary: "Confirm TOTP setup" } },
    "/auth/change-password": { post: { summary: "Change password" } },
    "/auth/logout": { post: { summary: "End session" } },
    "/me": { get: { summary: "Current user, role, permissions" } },
    "/org/campuses": { get: { summary: "List campuses" }, post: { summary: "Create campus" } },
    "/org/departments": { get: { summary: "List departments" }, post: { summary: "Create department" } },
    "/org/sections": { get: { summary: "List sections" }, post: { summary: "Create section" } },
    "/org/subjects": { get: { summary: "List subjects" }, post: { summary: "Create subject" } },
    "/org/rules": { get: { summary: "Get rules" }, patch: { summary: "Update rules" } },
    "/org/categories": { get: { summary: "List issue categories" }, post: { summary: "Create category" } },
    "/users": { get: { summary: "List users" }, post: { summary: "Create user" } },
    "/users/{id}/status": { patch: { summary: "Enable/disable user" } },
    "/users/{id}/revoke-sessions": { post: { summary: "Revoke user sessions" } },
    "/students": { get: { summary: "List students" }, post: { summary: "Create student" } },
    "/students/lookup": { get: { summary: "Lookup student by barcode" } },
    "/students/import": { post: { summary: "Bulk CSV import" } },
    "/students/{id}/photo": { get: { summary: "Stream student photo" } },
    "/cards": { get: { summary: "List cards" }, post: { summary: "Link card" } },
    "/cards/held": { get: { summary: "List held cards (cursor paginated)" } },
    "/cards/{id}": { patch: { summary: "Update card status/barcode" } },
    "/cards/{id}/hold": { post: { summary: "Hold card" } },
    "/cards/{id}/release": { post: { summary: "Release card" } },
    "/issues": { get: { summary: "List issues" }, post: { summary: "Raise issue" } },
    "/issues/{id}": { get: { summary: "Issue detail" } },
    "/issues/{id}/actions": { post: { summary: "HOD/Admin issue action" } },
    "/issues/{id}/response": { post: { summary: "Student reply" } },
    "/issues/{id}/appeal": { post: { summary: "Student appeal" } },
    "/issues/{id}/appeal-decision": { post: { summary: "Decide appeal" } },
    "/issues/{id}/evidence": { post: { summary: "Upload evidence photo" } },
    "/evidence/{id}": { get: { summary: "Stream evidence photo (logged)" } },
    "/passes": { post: { summary: "Issue 60s temporary pass" } },
    "/passes/verify": { post: { summary: "Verify temporary pass" } },
    "/notifications": { get: { summary: "List notifications" } },
    "/notifications/{id}/read": { patch: { summary: "Mark notification read" } },
    "/audit": { get: { summary: "Search audit log" } },
    "/audit/export": { get: { summary: "Export audit log CSV" } },
  },
};

const outPath = resolve(import.meta.dirname, "../../../../docs/openapi.json");
writeFileSync(outPath, `${JSON.stringify(spec, null, 2)}\n`, "utf8");
console.log(`Generated ${outPath}`);
