# Deployment Status & Production URLs

**Nothing is deployed yet.** Architecture v1.0 exists; no code has been built. This file records only what has been deployed **and verified**. Never write a URL, version or "LIVE" here from assumption (update it in the same commit as the deploy, with the command output that proves it).

Last updated: 16 December 2026

## Components

| Component | Platform | Staging | Production | URL / Path |
| --- | --- | --- | --- | --- |
| Web portals (`apps/web`) | Cloudflare Worker (vinext, OpenNext fallback) | Not started | Not started | — |
| API (`apps/api`) | Cloudflare Worker (Hono) | Not started | Not started | — |
| Jobs (`apps/jobs`) | Cloudflare Worker (queues, cron) | Not started | Not started | — |
| Issue timers | Cloudflare Workflows (`issue-timers`) | Not started | Not started | — |
| Live class session | Durable Object `ClassSession` | Not started | Not started | — |
| Core database | D1 `campus-core` | Not started | Not started | — |
| Attendance database 2026-27 | D1 `campus-attendance-2026-27` | Not started | Not started | — |
| Files | R2 `campus-files` | Not started | Not started | — |
| Audit export bucket | R2 with lock rule | Not started | Not started | — |
| Queue | `campus-events` | Not started | Not started | — |
| Android app | Google Play internal testing | Not started | Not started | — |
| iOS app | App Store / TestFlight | Not started | Not started | — (open decision: iOS in first release?) |

Status values: `Not started`, `In progress`, `Deployed (verified)`, `Failed`. Use `Deployed (verified)` only after the checks below pass.

## Environments

| Environment | Data | Notes |
| --- | --- | --- |
| local | Fake | Local bindings through Wrangler |
| staging | Fake | Merge to `main` deploys here; end-to-end tests run here |
| production | Real | Tag release, backup first, manual approval |

Each environment has its own D1 databases, R2 buckets, queues and secrets. Never copy real student data to local or staging.

## Accounts and Plans (fill in as they are set up)

- [ ] Cloudflare account created, two-factor on, few members, scoped API tokens
- [ ] Workers Paid plan active (required: scrypt CPU time, D1 Time Travel 30 days, Email Service beta)
- [ ] Billing alert set
- [ ] Domains chosen (web and API origins): not decided
- [ ] Firebase project for FCM (and APNs key for iOS): not created
- [ ] Google Play developer account: not created
- [ ] Apple developer account (only if iOS is in the first release): not decided
- [ ] SMS gateway with DLT registration (phase 3/4, can wait): not started
- [ ] Email sender domain verified in Cloudflare Email Service: not started

## Secrets Checklist (set with `wrangler secret put`, per environment)

Proposed list; finalise in Phase 0.

| Secret | local | staging | production |
| --- | --- | --- | --- |
| `TURNSTILE_SECRET` | ☐ | ☐ | ☐ |
| `TOTP_ENCRYPTION_KEY` | ☐ | ☐ | ☐ |
| `PASS_SIGNING_KEY` | ☐ | ☐ | ☐ |
| FCM credentials | ☐ | ☐ | ☐ |
| Email adapter credentials | ☐ | ☐ | ☐ |
| SMS gateway key (later) | — | — | — |

## Before Each Production Deploy

- [ ] Lint, type check, unit and API tests, Flutter analyze and test pass on the release tag
- [ ] Staging deployed from the same commit; end-to-end tests pass
- [ ] Backup taken (D1 Time Travel bookmark noted, plus export to R2)
- [ ] Migrations work with both the old and new code (rollback safe)
- [ ] Production migrations applied (core and current attendance database)
- [ ] Manual approval recorded
- [ ] `GET /api/v1/me` and login verified with a real account; `/api/*` forwarding verified
- [ ] Cookies are `HttpOnly`, `Secure`, `SameSite=Lax`; origin check rejects a foreign origin
- [ ] Turnstile, rate limits and WAF rules active
- [ ] Scope test run against staging: a user cannot read data outside their scope
- [ ] Alerts active: error rate, slow API, queue backlog, failed backup, database above 70% of its size limit
- [ ] Nightly audit export to the locked R2 bucket working

## Yearly Task (each new academic year)

- [ ] Create the new attendance D1 database (e.g. `campus-attendance-2027-28`) in every environment
- [ ] Add its binding (e.g. `ATT_2027`) to `wrangler.jsonc` and deploy
- [ ] Promote sections, disable leavers
- [ ] Record the date here when done

## Deployment Log

Add one row per real deploy. Include the Worker version ID printed by `wrangler deploy`.

| Date | Environment | Component | Version / ID | Verified by |
| --- | --- | --- | --- | --- |
| — | — | — | — | — |

## Mobile Distribution Log

| Date | Track | Version | Notes |
| --- | --- | --- | --- |
| — | — | — | — |
