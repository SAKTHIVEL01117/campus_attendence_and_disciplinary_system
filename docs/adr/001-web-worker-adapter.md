# ADR-001: Web Worker Adapter (vinext vs. OpenNext)

- **Date:** 2026-12-18 (Updated from 2026-12-17)
- **Status:** Superseded by `@opennextjs/cloudflare` fallback
- **Phase:** Phase 0 / Phase 5 Staging Preparation

## Context

`docs/architecture.md` §2 specifies Next.js 16 App Router on Cloudflare Workers using `vinext`, with OpenNext (`@opennextjs/cloudflare`) as the fallback if `vinext` has compatibility gaps.

## Evaluation

1. **`vinext` (`1.4.9`):** `pnpm dlx vinext check` reported 96% compatibility (13 supported, 1 partial, 0 issues), but ignores `turbopack.rules` (`@tailwindcss/turbopack` in `next.config.ts`) and replaces `next dev` / `next build` with Vite + `@vitejs/plugin-rsc` + `react-server-dom-webpack`.
2. **`@opennextjs/cloudflare` (`1.21.1`):** Preserves 100% of native Next.js 16.5.1 + Turbopack + React 19.3.1 build behavior, outputs `.open-next/worker.js` and `.open-next/assets`, and provides `getCloudflareContext({ async: true })` for the `API` Cloudflare Service Binding in `apps/web/app/api/[...path]/route.ts`.

## Decision

Use **`@opennextjs/cloudflare`** as the Cloudflare Workers adapter for `apps/web`:
- Entry point: `.open-next/worker.js` (`nodejs_compat`, `global_fetch_strictly_public`).
- Static assets: `.open-next/assets` (`binding: "ASSETS"`).
- Service binding: `API` -> `campus-api-staging` (staging) / `campus-api-production` (production).

## Consequences

- `next build` and `next dev` remain standard Next.js 16.
- On Windows, `opennextjs-cloudflare build` requires Developer Mode (or WSL/Linux CI) because Next.js standalone tracing creates symlinks under `.next/standalone/node_modules/.pnpm` (`EPERM` without symlink privileges). CI runs `build:worker` and `wrangler deploy --dry-run --env staging` on `ubuntu-latest`.
