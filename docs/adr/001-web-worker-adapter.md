# ADR-001: Web Worker Adapter (vinext vs. OpenNext)

- **Date:** 2026-12-17
- **Status:** Accepted
- **Phase:** Phase 0 (Setup)

## Context

`docs/architecture.md` §2 specifies Next.js 16 App Router on Cloudflare Workers using `vinext`, with OpenNext (`@opennextjs/cloudflare`) as the fallback if `vinext check` reveals compatibility gaps.

## Verification (`pnpm dlx vinext check` on `apps/web`)

- `vinext` version tested: `1.4.9`
- Result: **91% compatible (9 supported, 2 partial, 0 issues)**
- Supported: `next/font/google` (Inter), `next/image`, `tailwindcss`, `lucide-react`, `zod`, `react-hook-form`, App Router (`app/`).
- Partial: `turbopack` loader rules and `cacheComponents` (both were default `create-next-app` settings; personal portal pages must never be cached per `architecture.md` §7 anyway).

## Decision

Proceed with **`vinext`** as the Cloudflare Workers adapter for `apps/web`. Remove `cacheComponents` and `partialPrefetching` from `next.config.ts` so personal pages remain dynamic and uncached.

## Consequences

- `apps/web` can deploy to Cloudflare Workers via `vinext` + `wrangler`.
- If a future Next.js feature needed in Phases 1–4 hits a `vinext` runtime gap, we will switch to `@opennextjs/cloudflare` and supersede this ADR.
