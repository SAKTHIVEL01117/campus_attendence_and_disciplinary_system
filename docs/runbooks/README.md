# Operational Runbooks

Runbooks per `docs/architecture.md` §16 (updated for Backblaze B2 S3-compatible storage):

- [restore-drill.md](./restore-drill.md) — D1 Time Travel + nightly Backblaze B2 `audit-exports/` restore procedure
- [yearly-attendance-rollover.md](./yearly-attendance-rollover.md) — Creating `ATT_<year>`, binding, deploying, promoting sections, disabling leavers
- [breach-response.md](./breach-response.md) — DPDP Act 2023 breach notification & session revocation
- [paper-register-fallback.md](./paper-register-fallback.md) — Manual attendance entry during system downtime
