# Runbook: Security Incident & Breach Response (DPDP Act 2023)

**Named Incident Owner:** *(Fill in before Phase 6 Pilot)*

## 1. Immediate Containment (First 15 Minutes)
1. **Revoke compromised user sessions:** `POST /api/v1/users/{id}/revoke-sessions` or disable account (`PATCH /api/v1/users/{id}/status` with `status: "disabled"`).
2. **Rotate secrets if credential exposure is suspected:**
   - Rotate `TOTP_ENCRYPTION_KEY`, `PASS_SIGNING_KEY`, `TURNSTILE_SECRET` via `wrangler secret put`.
   - Rotate Backblaze B2 Application Key (`B2_ACCESS_KEY_ID`, `B2_SECRET_ACCESS_KEY`) in Backblaze Console and update Workers secrets; revoke the compromised B2 key.
3. **Preserve evidence:** Do not modify `audit_log`; export `audit-exports/` NDJSON from Backblaze B2.

## 2. Investigation & Notification
1. Query `audit_log` (`GET /api/v1/audit`) by `actor_id`, `entity`, and timestamp window.
2. Confirm no PII or raw incident details leaked in push notifications or browser titles.
3. Notify the college's legal adviser and follow India DPDP Act 2023 notification timelines if personal data was exposed.
