# Runbook: Backup & Restore Drill (D1 Time Travel + Backblaze B2)

**Frequency:** Test once per term (and before production pilot).  
**Scope:** `campus-core`, `campus-attendance-2026-27`, and Backblaze B2 `audit-exports/`.

## 1. Record Current Bookmark Before Maintenance / Tag Release
```powershell
cd apps/api
pnpm exec wrangler d1 time-travel info campus-core --env production
pnpm exec wrangler d1 time-travel info campus-attendance-2026-27 --env production
```
Record both bookmarks in `instructions/Deployment Status & Production URLs.md`.

## 2. Restore D1 to a Specific Timestamp or Bookmark (Staging Drill First)
```powershell
# Always verify on staging first; never test restore directly on production
pnpm exec wrangler d1 time-travel restore campus-core-staging --env staging --timestamp="<ISO-8601-UTC>"
pnpm exec wrangler d1 time-travel restore campus-attendance-2026-27-staging --env staging --timestamp="<ISO-8601-UTC>"
```

## 3. Verify Nightly Audit Log Export in Backblaze B2
1. Confirm `apps/jobs` cron (`0 20 * * *`) wrote `audit-exports/YYYY-MM-DD.ndjson` to the private B2 bucket (`campus-disciplinary-system-prod` / `-staging`).
2. Verify row counts match `SELECT COUNT(*) FROM audit_log WHERE created_at >= ...`.
3. Confirm restored D1 passes `GET /api/v1/health` and scope-isolation smoke tests.
