# Runbook: Paper-Register Fallback During Outage

**Trigger:** Campus network outage or Cloudflare/API unavailability exceeding 5 minutes at period start.

## 1. During the Outage
1. Staff record attendance on the department's paper register (date, period/slot, section, subject, register numbers of absent/late students, and headcount).
2. If mobile offline roster is already cached (within 24h), staff may continue scanning offline; `OfflineScanQueue` will sync automatically when connectivity returns.

## 2. Recovery After Connectivity Restores
1. Open the class session (`POST /api/v1/sessions` or `/staff/sessions/[id]`).
2. Enter paper-register entries using **Manual** marking (`method: "manual"`, `note: "Paper register fallback - outage"`).
3. Verify total headcount and submit (`POST /api/v1/sessions/:id/submit`).
4. If the session was already submitted, submit a correction request (`POST /api/v1/attendance/corrections`) with the paper register reference for HOD approval.
