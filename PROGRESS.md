# Progress — Campus Attendance and Discipline System

**Source of truth:** `docs/architecture.md` (v1.0, 14 December 2026)  
**UI Design System:** `instructions/ui-design-system.md` (Academic Navy)  
**Last updated:** 17 December 2026

## Current Phase: Phase 2 — Issues, Evidence, Card Holds & Passes (Complete & Verified)

### Completed (Verified)
- **Phase 0 & 1:** Monorepo, `vinext` ADR-001, Academic Navy UI system, ADR-002, Core D1 schema + triggers, `scrypt` auth/TOTP/RBAC, `org`/`users`/`students`/`cards`/`audit`, `/login`, `/master/*`, `/admin/*`.
- **Phase 2 Shared (`packages/shared`):** Working-hours/days IST calculator (`working-time.ts`), `ISSUE_ACTION_TYPES` & `SEVERITY_SUGGESTIONS`, Phase 2 Zod schemas.
- **Phase 2 API & Workflows (`apps/api`):** `issues` module (full §6.2 lifecycle, `version` `409` optimistic concurrency, guard rules, cross-scope checks), `evidence` module (JPEG/PNG magic-byte check, ≤5 MB, SHA-256, private R2, `Cache-Control: no-store`, view audit logging), `IssueTimers` Workflow, `cards` hold/release (`idx_one_open_hold`), `passes` (60s HMAC-SHA256 rotating token + `/passes/verify`), `notifications` routes.
- **Phase 2 Jobs (`apps/jobs`):** Idempotent `EVENTS` queue consumer (`processed_events`), `PushAdapter` ("You have a new update"), `EmailAdapter`.
- **Phase 2 Web (`apps/web`):** `SeverityBadge`, `StatutoryNotice`, `DeadlineChip`, `IssueTimeline`, `EvidenceGallery`, `GateResult`, `/staff/issues*`, `/hod/*`, `/admin/issues`, `/student/{issues,card,profile}`, `/gate`.
- **Phase 2 Mobile (`apps/mobile`):** `TokenStorage`, `ApiClient`, `buildAppRouter`, `GateResultCard`, `TempPassCardScreen`, `RaiseIssueScreen`.
- **Quality Gates:** `pnpm lint` (0 errors), `pnpm typecheck`, `pnpm test` (`packages/shared` 3/3, `apps/api` 14/14 across 4 test files), `pnpm build` (25 routes), `wrangler deploy --dry-run` (`api` 472.83 KiB, `jobs` 311.51 KiB) all exited `0`.

### Not Run Locally
- `flutter analyze && flutter test` (`flutter` not in local `PATH`; configured in `.github/workflows/ci.yml`).
- Playwright browser E2E (scheduled once staging/browser runner is configured).

### Next Up: Phase 3 — Attendance, Durable Object & Offline Sync
1. `ATT_2026` attendance D1 schema (`class_sessions`, `attendance`, `attendance_corrections`).
2. `timetable` module + `ClassSession` Durable Object + offline mobile `drift` queue & sync.
3. `attendance_summary` recalculation job + nightly repair cron.
