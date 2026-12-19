# Runbook: Yearly Attendance Database Rollover (`ATT_2027`)

**Frequency:** Annually before each new academic year.  
**Rule:** Never join across `core` and `ATT_<year>` D1 databases (`docs/architecture.md` §9).

## 1. Create New Attendance D1 Databases
```powershell
cd apps/api
pnpm exec wrangler d1 create campus-attendance-2027-28-staging
pnpm exec wrangler d1 create campus-attendance-2027-28
```

## 2. Add Bindings & Apply Migrations
1. Add `ATT_2027` binding to `apps/api/wrangler.jsonc` and `apps/jobs/wrangler.jsonc` for `local`, `staging`, and `production`.
2. Add `"2027-28": env.ATT_2027` to `getAttendanceD1()` in `apps/api/src/lib/attendance-db.ts` and `apps/jobs/src/index.ts`.
3. Apply migrations:
   ```powershell
   pnpm exec wrangler d1 migrations apply campus-attendance-2027-28-staging --env staging --remote
   pnpm exec wrangler d1 migrations apply campus-attendance-2027-28 --env production --remote
   ```

## 3. Promote Sections & Disable Leavers
1. Create new academic year sections (`/admin/timetable` / `/master/org`).
2. Update graduating/leaving students (`status = 'graduated'` or `'left'`) and revoke their sessions (`POST /users/:id/revoke-sessions`).
3. Deploy updated `api` and `jobs` Workers and verify `GET /api/v1/reports/attendance?academicYear=2027-28`.
