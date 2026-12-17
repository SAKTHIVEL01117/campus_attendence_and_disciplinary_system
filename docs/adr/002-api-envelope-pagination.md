# ADR-002: API Success Envelope & Cursor Pagination

- **Date:** 2026-12-17
- **Status:** Accepted
- **Phase:** Phase 1 (Foundation)

## Context

`docs/architecture.md` §11 fixes the error envelope (`{ error: { code, message, requestId } }`) and requires cursor pagination for all lists, while leaving the exact success envelope and pagination field names to be fixed in Phase 1.

## Decision

1. **Single-item / action success envelope:**
   ```json
   {
     "data": { ... },
     "requestId": "019..."
   }
   ```
2. **Cursor-paginated list envelope:**
   ```json
   {
     "data": [ ... ],
     "pagination": {
       "nextCursor": "string | null",
       "prevCursor": "string | null",
       "limit": 20
     },
     "requestId": "019..."
   }
   ```
   - Query parameters: `cursor` (optional opaque base64url cursor), `direction` (`"next" | "prev"`, default `"next"`), `limit` (integer `1..100`, default `20`).
   - No total-count queries (`COUNT(*)`) on paginated lists; UI shows `Previous` / `Next` buttons only.

## Consequences

- All `/api/v1/*` endpoints (except `/api/v1/health` and binary file/CSV downloads) return `{ data, requestId }` or `{ data, pagination, requestId }`.
- Shared Zod schemas in `packages/shared` enforce these envelopes across API, web, and generated OpenAPI/Dart clients.
