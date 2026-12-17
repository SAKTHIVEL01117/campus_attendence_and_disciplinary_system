# Phase 4 Implementation Plan — Insight & Reports

**Reference:** `docs/architecture.md` (v1.0) §4, §5, §9, §11, §15  
**Design System:** `instructions/ui-design-system.md` (Part 6 Charts — Recharts, Part 8 `ChartCard`)  
**Mockups:** `public/designs/` (`HOD · Reports.png`, `Admin · Reports.png`, `Management · Dashboard.png`)  
**Goal:** Summary-backed analytics, cross-campus management dashboards, and CSV exports—reading nightly summary tables (`attendance_summary`, `issues`), never millions of raw `attendance` rows.  
**Done when:** Report figures match raw `attendance` and `issues` data across both campuses.

---

## 1. Reports API (`apps/api/src/modules/reports/routes.ts`)

Enforce `requirePermission("view_reports")` and scope in every query (`all` for SA/Management, `campus` for CA, `dept` for HOD, `own` for Staff/Student):
1. **`GET /reports/attendance`:**
   - Reads `attendance_summary` joined with `students -> sections -> departments -> subjects` (plus `settings` for `attendance_threshold_pct`).
   - Returns: campus/department comparison averages, shortage count (students below `attendance_threshold_pct`), and per-department breakdown.
   - Supports `?format=csv` (or `GET /reports/attendance/export`) with formula-injection sanitization.
2. **`GET /reports/discipline`:**
   - Reads `issues` joined with `departments`, `issue_categories`, and `card_custody`.
   - Returns: issues per week (for Recharts bar chart), status/severity breakdown, escalated/overdue counts, and repeat-case students (students with ≥2 issues).
3. **Update `docs/openapi.json`** via `generate-openapi.ts`.

---

## 2. Shared Chart Component (`apps/web/components/dashboard/ChartCard.tsx`)

- Build `ChartCard` using `recharts` (`ResponsiveContainer`, `BarChart`, `Bar`, `XAxis`, `YAxis`, `CartesianGrid`, `Tooltip`):
  - Series colors strictly `var(--chart-1)` through `var(--chart-4)` (or status tokens for attendance distribution).
  - Grid `1px dashed var(--chart-grid)`, axis labels `var(--chart-axis)` 12px, tooltip using `bg-surface border border-border`.
  - Include a collapsible/accessible **text summary or table alternative** for every chart (`ui-design-system.md` Part 6).
- Register `ChartCard` in `instructions/ui-design-system.md` Part 8.

---

## 3. Web Portals (`apps/web`)

Build each screen side-by-side against its `public/designs/` mockup with loading, empty, and error states:
1. **`/hod/reports` (`HOD · Reports.png`):**
   - Issues per week bar chart (`ChartCard`) + accessible table summary.
   - Repeat-case students table + department attendance shortage summary.
2. **`/admin/reports` (`Admin · Reports.png`):**
   - Department comparison (`CSE`, `IT`, `AIDS`, `ECE`, `MECH`, `AERO`) for attendance % and open/escalated issues.
   - CSV export button (`<a href="/api/v1/reports/attendance?format=csv" download>`).
3. **`/management` (`Management · Dashboard.png`):**
   - Create `apps/web/app/(portal)/management/layout.tsx` (role `management` / `super_admin`, read-only) and `page.tsx`.
   - Side-by-side Campus A vs Campus B comparison cards, attendance & discipline charts, and read-only KPIs.

---

## 4. Optional / Deferred Adapters (Only if Confirmed)

- **SMS to parents (`apps/jobs`):** Behind `SmsAdapter` interface (Indian DLT registration required before enabling).
- **Workers AI note drafts (`apps/api`):** Behind `AiDraftAdapter` interface (optional staff helper).

---

## 5. Phase 4 Quality Gate

- **API tests (`apps/api/src/phase4.test.ts`):** Verify `GET /reports/attendance` and `GET /reports/discipline` match raw `attendance` and `issues` counts across both campuses, and verify `management` is strictly read-only (`403` on all write endpoints) and `CA`/`HOD` cannot read other campuses/departments.
- **Design check:** Side-by-side comparison of `/hod/reports`, `/admin/reports`, and `/management` against `public/designs/`.
