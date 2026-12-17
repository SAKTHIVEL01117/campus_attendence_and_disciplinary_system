# UI Design System — Campus Attendance and Discipline System

Single source of truth for all UI work (web and mobile). It replaces the three old files `ui-tokens.md`, `ui-rules.md` and `ui-registry.md` (from the JobPilot project). Read it before building any screen or component, and update Part 8 (Registry) after building each component.

Theme: **Academic Navy** (calm institutional blue; red, amber and green are reserved for meaning). To change theme later, edit only the "brand" lines in Part 2.

Contents: 1 How to use · 2 Tokens (`globals.css`) · 3 Color usage · 4 Typography · 5 Layout and navigation · 6 Component rules · 7 Mobile (Flutter) · 8 Registry · 9 Invariants

---

## 1. How to Use

- Web uses **Tailwind CSS v4** with shadcn/ui. Tokens are CSS variables in `app/globals.css`, exposed to Tailwind with `@theme inline`. No colors in `tailwind.config.ts`.
- Tokens come in **light and dark** values (dark applies when `<html class="dark">`). Components never branch on theme; they just use token classes.
- Never use hex values, raw Tailwind palette classes (`bg-blue-600`, `text-gray-500`) or shadcn's default palette in components.

```tsx
// Correct
className="bg-surface text-text-primary border-border"
className="bg-success-bg text-success"
style={{ color: "var(--text-primary)" }}

// Never
className="bg-[#F8FAFC] text-[#0F172A]"
className="bg-green-500 text-gray-600"
```

- shadcn/ui: run its init, then **replace** the generated color variables with the mapping in Part 2 (the "shadcn aliases" block). Do not keep two palettes.
- The Flutter app uses the same values (Part 7). Change a color in both places in one commit.

---

## 2. Tokens — `app/globals.css`

```css
@import "tailwindcss";

@custom-variant dark (&:where(.dark, .dark *));

:root {
  /* Surfaces */
  --background: #f8fafc;
  --surface: #ffffff;
  --surface-secondary: #f1f5f9;

  /* Borders */
  --border: #e2e8f0;
  --border-strong: #cbd5e1;

  /* Text */
  --text-primary: #0f172a;
  --text-secondary: #475569;
  --text-muted: #64748b;

  /* Brand (Academic Navy) */
  --primary: #1e3a8a;
  --primary-hover: #172f6f;
  --primary-foreground: #ffffff;
  --primary-subtle: #eaf0ff;
  --highlight: #0ea5e9;
  --highlight-foreground: #0b1220;

  /* Meaning (foreground and soft background) */
  --success: #15803d;  --success-bg: #dcfce7;
  --warning: #b45309;  --warning-bg: #fef3c7;
  --danger:  #b91c1c;  --danger-bg:  #fee2e2;
  --info:    #0369a1;  --info-bg:    #e0f2fe;
  --hold:    #6d28d9;  --hold-bg:    #ede9fe;
  --severe:  #c2410c;  --severe-bg:  #ffedd5;
  --neutral: #475569;  --neutral-bg: #f1f5f9;

  /* Charts */
  --chart-1: #1e3a8a;
  --chart-2: #0ea5e9;
  --chart-3: #64748b;
  --chart-4: #6d28d9;
  --chart-grid: #e2e8f0;
  --chart-axis: #64748b;

  --elevation-card: 0 1px 3px rgb(15 23 42 / 0.08), 0 1px 2px -1px rgb(15 23 42 / 0.06);
}

.dark {
  --background: #0b1220;
  --surface: #121a2b;
  --surface-secondary: #182238;

  --border: #243049;
  --border-strong: #33425f;

  --text-primary: #e5e9f2;
  --text-secondary: #a3afc4;
  --text-muted: #8190a8;

  --primary: #60a5fa;
  --primary-hover: #93c5fd;
  --primary-foreground: #0b1220;
  --primary-subtle: rgb(96 165 250 / 0.14);
  --highlight: #38bdf8;
  --highlight-foreground: #0b1220;

  --success: #4ade80;  --success-bg: rgb(74 222 128 / 0.15);
  --warning: #fbbf24;  --warning-bg: rgb(251 191 36 / 0.15);
  --danger:  #f87171;  --danger-bg:  rgb(248 113 113 / 0.15);
  --info:    #38bdf8;  --info-bg:    rgb(56 189 248 / 0.15);
  --hold:    #a78bfa;  --hold-bg:    rgb(167 139 250 / 0.15);
  --severe:  #fb923c;  --severe-bg:  rgb(251 146 60 / 0.15);
  --neutral: #94a3b8;  --neutral-bg: rgb(148 163 184 / 0.15);

  --chart-1: #60a5fa;
  --chart-2: #38bdf8;
  --chart-3: #94a3b8;
  --chart-4: #a78bfa;
  --chart-grid: #243049;
  --chart-axis: #8190a8;

  --elevation-card: none;
}

@theme inline {
  --font-sans: var(--font-inter), ui-sans-serif, system-ui, sans-serif;

  --color-background: var(--background);
  --color-surface: var(--surface);
  --color-surface-secondary: var(--surface-secondary);
  --color-border: var(--border);
  --color-border-strong: var(--border-strong);
  --color-text-primary: var(--text-primary);
  --color-text-secondary: var(--text-secondary);
  --color-text-muted: var(--text-muted);

  --color-primary: var(--primary);
  --color-primary-hover: var(--primary-hover);
  --color-primary-foreground: var(--primary-foreground);
  --color-primary-subtle: var(--primary-subtle);
  --color-highlight: var(--highlight);
  --color-highlight-foreground: var(--highlight-foreground);

  --color-success: var(--success);  --color-success-bg: var(--success-bg);
  --color-warning: var(--warning);  --color-warning-bg: var(--warning-bg);
  --color-danger: var(--danger);    --color-danger-bg: var(--danger-bg);
  --color-info: var(--info);        --color-info-bg: var(--info-bg);
  --color-hold: var(--hold);        --color-hold-bg: var(--hold-bg);
  --color-severe: var(--severe);    --color-severe-bg: var(--severe-bg);
  --color-neutral: var(--neutral);  --color-neutral-bg: var(--neutral-bg);

  --color-chart-1: var(--chart-1);
  --color-chart-2: var(--chart-2);
  --color-chart-3: var(--chart-3);
  --color-chart-4: var(--chart-4);

  /* shadcn/ui aliases (so generated components pick up this palette) */
  --color-foreground: var(--text-primary);
  --color-card: var(--surface);
  --color-card-foreground: var(--text-primary);
  --color-popover: var(--surface);
  --color-popover-foreground: var(--text-primary);
  --color-secondary: var(--surface-secondary);
  --color-secondary-foreground: var(--text-primary);
  --color-muted: var(--surface-secondary);
  --color-muted-foreground: var(--text-muted);
  --color-accent: var(--surface-secondary);
  --color-accent-foreground: var(--text-primary);
  --color-destructive: var(--danger);
  --color-input: var(--border-strong);
  --color-ring: var(--highlight);

  --radius-sm: 4px;
  --radius-md: 8px;
  --radius-lg: 12px;
  --radius-xl: 16px;
  --radius-full: 9999px;

  --shadow-card: var(--elevation-card);
}
```

Notes:
- `highlight` (sky) is the brand accent. It is **not** named `accent`, because shadcn uses `accent` for hover backgrounds. Use `highlight` only for focus rings, active indicator bars, chart series 2 and decorative marks. **Never use it for text on white** (it fails text contrast). Links and active nav text use `primary`.
- Status pairs (`success` + `success-bg`, etc.) are the only way to express meaning. `severe` is the orange between warning and danger.
- Theme switching: default follows the system setting; a toggle sets `class="dark"` and stores the choice in `localStorage` (wrap in try/catch). Use a tiny inline script in the root layout to apply the class before paint, so there is no flash.
- Verify contrast with a checker when you change any value. Status text on its `-bg` and `primary-foreground` on `primary` must reach WCAG AA (4.5:1).

---

## 3. Color Usage Guide

### Page and surfaces

| Element | Token |
| --- | --- |
| Page background | `bg-background` |
| Card, table, dialog | `bg-surface` |
| Table header, hover row, filter bar, input group | `bg-surface-secondary` |
| Default border | `border-border` |
| Input border, strong dividers | `border-border-strong` |

### Text

| Element | Token |
| --- | --- |
| Headings, primary content | `text-text-primary` |
| Labels, secondary content | `text-text-secondary` |
| Placeholder, timestamps, hints | `text-text-muted` |
| Links, active nav item | `text-primary` |

### Brand

| Element | Token |
| --- | --- |
| Primary button | `bg-primary text-primary-foreground hover:bg-primary-hover` |
| Active nav item background | `bg-primary-subtle text-primary` |
| Focus ring | `focus-visible:ring-2 ring-highlight` |
| Active indicator bar | `border-l-[3px] border-highlight` |

### Status mapping (single table; use these everywhere)

| Domain | Value | Token pair | Label (always show) |
| --- | --- | --- | --- |
| Attendance | present | `success` | Present |
| Attendance | late | `warning` | Late |
| Attendance | absent | `danger` | Absent |
| Attendance | on_duty | `info` | On duty |
| Attendance | not yet marked | `neutral` | Not marked |
| Severity | low | `neutral` | Low |
| Severity | medium | `warning` | Medium |
| Severity | high | `severe` | High |
| Severity | critical | `danger`, solid (`bg-danger text-primary-foreground`) | Critical |
| Card | active | `success` | Active |
| Card | held | `hold` | Held |
| Card | lost | `severe` | Lost |
| Card | blocked | `danger` | Blocked |
| Issue | raised, acknowledged | `info` | Raised / Acknowledged |
| Issue | awaiting_response, under_review | `warning` | Awaiting reply / Under review |
| Issue | action_taken | `success` | Action taken |
| Issue | appealed | `hold` | Appealed |
| Issue | closed, dismissed | `neutral` | Closed / Dismissed |
| Flags | escalated, overdue | `danger` outline badge / `text-danger` | Escalated / Overdue |

Rules:
- **Never show status by color alone.** Every status shows an icon and a text label (for example ✓ Present, ⏱ Late, ✕ Absent). Some users are color-blind and phones are used in sunlight.
- Attendance percentage coloring uses the college's configured thresholds (not confirmed yet). Read them from settings; never hard-code 75%.
- Dashboard "attendance distribution" charts use the attendance status tokens, not the generic chart series.

---

## 4. Typography

Font: **Inter**. Load with `next/font/google` in the root layout and put the variable class on `<html>`:

```tsx
import { Inter } from "next/font/google";
const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
```

The `--font-sans` token in Part 2 reads `--font-inter`. **Check in Phase 0 that `next/font/google` works under vinext** (`npx vinext check`). If it does not, self-host with `@fontsource-variable/inter` and keep the same variable name. The Flutter app bundles Inter as an asset (works offline); do not fetch fonts at runtime.

| Element | Size | Weight | Line height | Color |
| --- | --- | --- | --- | --- |
| Page title | 24px | 600 | 32px | `text-text-primary` |
| Section / card heading | 16px | 600 | 24px | `text-text-primary` |
| Stat number | 30px | 600 | 36px | `text-text-primary` |
| Body / table cell | 14px | 400 | 20px | `text-text-primary` |
| Label, nav item, button | 14px | 500 | 20px | `text-text-secondary` (nav active: `text-primary`) |
| Table column header | 12px | 500, uppercase | 16px | `text-text-secondary` |
| Badge | 12px | 500 | 16px | status pair |
| Muted / timestamp / hint | 12px | 400 | 16px | `text-text-muted` |
| Chart axis | 12px | 400 | 15px | `var(--chart-axis)` |
| Gate result headline | 32px | 700 | 40px | status token |

- One weight per element. Numbers in tables and counters use `tabular-nums`.
- Dates and times display in **Asia/Kolkata**, for example `16 Dec 2026, 3:14 pm`. Store UTC; convert only at the edge of the UI.

---

## 5. Layout and Navigation

### Web shell (all portals)

- Left **sidebar**, 256px wide, collapsible to 64px (icons only). Menu items come from the user's role and permissions in `packages/shared`; hide what the role cannot open (the API still enforces access).
- **Header**, 56px, `bg-surface border-b border-border`, sticky. Contains: page breadcrumb, **scope label** (for example `Campus A · CSE`, always visible so users know whose data they see), notifications, theme toggle, user menu.
- Below `lg` the sidebar becomes a slide-in sheet opened from a menu button.
- Content: max width 1440px, centered, padding `p-4` on phones, `md:p-6`, `lg:p-8`. Gap between sections 24px (`gap-6`).
- `/gate` has no sidebar: a single full-screen task layout.
- Sticky header and modal layers are the only floating elements. Toasts appear top-right on desktop and bottom on phones.

### Screen rules

- Every screen has **loading** (skeletons), **empty** and **error** states.
- Lists use **cursor pagination**: Previous / Next (or "Load more"). Do not show page numbers or "of N total".
- Destructive actions need a confirmation dialog. Super-admin overrides and attendance corrections need a **reason dialog** with a required text field (minimum length enforced) because the reason goes to the audit log.
- Error text is human readable. Show the request ID in small muted text for support; never show raw server errors.
- **Privacy in the UI:** no student names or incident details in browser tab titles, URLs or toasts. Evidence images load through the API (never public URLs) and are not cached on shared devices.
- Show the statutory notice banner (`info` pair) on issues in ragging or harassment categories: "This case must also follow the college's statutory committee process."

---

## 6. Component Rules

### Cards

```
bg-surface border border-border rounded-xl p-4 md:p-6 shadow-card
```

Cards are always `surface`. Color goes inside cards via badges, bars and text, never on the card surface. No gradients on cards. Do not nest more than two radius levels.

### Buttons

| Variant | Classes |
| --- | --- |
| Primary | `bg-primary text-primary-foreground hover:bg-primary-hover rounded-md px-4 py-2 text-sm font-medium` |
| Secondary | `bg-surface border border-border-strong text-text-primary hover:bg-surface-secondary rounded-md px-4 py-2 text-sm font-medium` |
| Ghost | `text-text-secondary hover:bg-surface-secondary rounded-md px-3 py-2 text-sm font-medium` |
| Destructive | `bg-danger text-primary-foreground rounded-md px-4 py-2 text-sm font-medium` |

Minimum touch target 44px on touch screens. One primary button per view area.

### Inputs

```
bg-surface border border-border-strong rounded-md px-3 py-2 text-sm text-text-primary
placeholder:text-text-muted focus-visible:ring-2 focus-visible:ring-highlight focus-visible:border-highlight
```

Label above the field, error below in `text-danger` with an icon. Forms use React Hook Form + Zod, the same Zod schemas as the API.

### Badges

`rounded-full px-2 py-0.5 text-xs font-medium` with the status pair, an icon, and a text label. Count badges (for example unsynced scans) use `rounded-sm`.

### Tables (TanStack Table)

- White rows separated by `border-b border-border`, no zebra striping.
- Header: `bg-surface-secondary`, 12px uppercase `text-text-secondary`, `px-4 py-3`. Cells `px-4 py-3`.
- Row hover: `hover:bg-surface-secondary`. Clickable rows show a pointer and a visible focus state.
- Footer: cursor pagination controls (Previous / Next, `rounded-md` secondary buttons).
- On phones, tables become stacked cards.

### Attendance percentage bar

Height 4px, `rounded-full`, track `bg-border`, fill by threshold tokens (`success`, `warning`, `danger`). Always show the number next to it.

### Empty and error states

Centered, `text-text-muted`, optional icon, one-line explanation, CTA button only if there is a logical next action. Error state offers Retry.

### Charts (Recharts)

Series colors `var(--chart-1)` to `var(--chart-4)`; attendance distribution uses status tokens. Grid `1px dashed var(--chart-grid)`, axis labels `var(--chart-axis)` 12px, tooltips use `surface` with `border`. Provide a text summary or table alternative for every chart. Charts read the nightly summary endpoints; never compute attendance maths in the browser.

### Scanner screens (staff attendance, raise issue, gate)

- Large live **camera view**, with a visible fallback to type or search.
- After each scan, a **student card**: large photo (for the visual check), name, register number, section. Result is shown by color, icon and text:
  - Accepted: `success` · "Marked present"
  - Late: `warning` · "Marked late"
  - Duplicate: `warning` · "Already scanned"
  - Blocked card / wrong section: `danger` · reason in words
- Counter chips: "Scanned 38 / Roster 42", unsynced count badge, and an **offline banner** (`warning` pair) when there is no network.
- Submit shows the headcount comparison and says how many unscanned students will become absent.

### Gate result (`/gate`)

A full-width panel, readable at arm's length: photo, name, big status headline (32px, 700), validity time. Valid = `success-bg`, blocked or expired = `danger-bg`. Shows only name, photo and validity (nothing else about the student).

### Issue detail

Header with severity badge, status badge and deadline chip (turns `text-danger` when overdue, "Escalated" badge when flagged). Vertical **timeline** of `issue_actions` using concentric dots (16px outer ring in the status `-bg`, 8px inner dot in the status color, white or surface border). Evidence thumbnails open in a viewer; each view is logged by the API. Reply and appeal forms for students; action panel for HODs; version conflict (409) shows "This issue was updated. Reload it." with a Reload button.

### Notifications and toasts

Short, no names or incident details ("You have a new update"). Success toast 4 seconds; errors stay until dismissed.

---

## 7. Mobile (Flutter) Tokens

Same palette, same names. Put this in `apps/mobile/lib/core/theme/app_theme.dart`. Fonts: bundle Inter in `assets/fonts/` and declare it in `pubspec.yaml` (no runtime download).

```dart
import 'package:flutter/material.dart';

class StatusStyle {
  const StatusStyle({required this.fg, required this.bg});
  final Color fg;
  final Color bg;
}

@immutable
class StatusColors extends ThemeExtension<StatusColors> {
  const StatusColors({
    required this.success,
    required this.warning,
    required this.danger,
    required this.info,
    required this.hold,
    required this.severe,
    required this.neutral,
  });

  final StatusStyle success;
  final StatusStyle warning;
  final StatusStyle danger;
  final StatusStyle info;
  final StatusStyle hold;
  final StatusStyle severe;
  final StatusStyle neutral;

  static const light = StatusColors(
    success: StatusStyle(fg: Color(0xFF15803D), bg: Color(0xFFDCFCE7)),
    warning: StatusStyle(fg: Color(0xFFB45309), bg: Color(0xFFFEF3C7)),
    danger: StatusStyle(fg: Color(0xFFB91C1C), bg: Color(0xFFFEE2E2)),
    info: StatusStyle(fg: Color(0xFF0369A1), bg: Color(0xFFE0F2FE)),
    hold: StatusStyle(fg: Color(0xFF6D28D9), bg: Color(0xFFEDE9FE)),
    severe: StatusStyle(fg: Color(0xFFC2410C), bg: Color(0xFFFFEDD5)),
    neutral: StatusStyle(fg: Color(0xFF475569), bg: Color(0xFFF1F5F9)),
  );

  static const dark = StatusColors(
    success: StatusStyle(fg: Color(0xFF4ADE80), bg: Color(0x264ADE80)),
    warning: StatusStyle(fg: Color(0xFFFBBF24), bg: Color(0x26FBBF24)),
    danger: StatusStyle(fg: Color(0xFFF87171), bg: Color(0x26F87171)),
    info: StatusStyle(fg: Color(0xFF38BDF8), bg: Color(0x2638BDF8)),
    hold: StatusStyle(fg: Color(0xFFA78BFA), bg: Color(0x26A78BFA)),
    severe: StatusStyle(fg: Color(0xFFFB923C), bg: Color(0x26FB923C)),
    neutral: StatusStyle(fg: Color(0xFF94A3B8), bg: Color(0x2694A3B8)),
  );

  @override
  StatusColors copyWith({
    StatusStyle? success,
    StatusStyle? warning,
    StatusStyle? danger,
    StatusStyle? info,
    StatusStyle? hold,
    StatusStyle? severe,
    StatusStyle? neutral,
  }) {
    return StatusColors(
      success: success ?? this.success,
      warning: warning ?? this.warning,
      danger: danger ?? this.danger,
      info: info ?? this.info,
      hold: hold ?? this.hold,
      severe: severe ?? this.severe,
      neutral: neutral ?? this.neutral,
    );
  }

  @override
  StatusColors lerp(ThemeExtension<StatusColors>? other, double t) => this;
}

ThemeData buildAppTheme(Brightness brightness) {
  final isDark = brightness == Brightness.dark;

  final scheme = isDark
      ? const ColorScheme(
          brightness: Brightness.dark,
          primary: Color(0xFF60A5FA),
          onPrimary: Color(0xFF0B1220),
          secondary: Color(0xFF38BDF8),
          onSecondary: Color(0xFF0B1220),
          error: Color(0xFFF87171),
          onError: Color(0xFF0B1220),
          surface: Color(0xFF121A2B),
          onSurface: Color(0xFFE5E9F2),
          outline: Color(0xFF33425F),
          outlineVariant: Color(0xFF243049),
        )
      : const ColorScheme(
          brightness: Brightness.light,
          primary: Color(0xFF1E3A8A),
          onPrimary: Color(0xFFFFFFFF),
          secondary: Color(0xFF0EA5E9),
          onSecondary: Color(0xFF0B1220),
          error: Color(0xFFB91C1C),
          onError: Color(0xFFFFFFFF),
          surface: Color(0xFFFFFFFF),
          onSurface: Color(0xFF0F172A),
          outline: Color(0xFFCBD5E1),
          outlineVariant: Color(0xFFE2E8F0),
        );

  return ThemeData(
    useMaterial3: true,
    brightness: brightness,
    colorScheme: scheme,
    fontFamily: 'Inter',
    scaffoldBackgroundColor:
        isDark ? const Color(0xFF0B1220) : const Color(0xFFF8FAFC),
    cardTheme: CardThemeData(
      color: scheme.surface,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(color: scheme.outlineVariant),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(8),
        borderSide: BorderSide(color: scheme.outline),
      ),
      contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size(48, 48),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
      ),
    ),
    extensions: <ThemeExtension<dynamic>>[
      isDark ? StatusColors.dark : StatusColors.light,
    ],
  );
}
```

Mobile rules:
- Bottom navigation, at most 5 tabs; the signed-in role decides the tabs (`go_router` guards).
- Touch targets at least 48dp. The scan button is large and reachable with one thumb.
- Use `Theme.of(context).extension<StatusColors>()!` for status chips; same mapping table as Part 3; icon and label always.
- Theme follows the system setting by default.
- Photo handling follows the privacy rules (compress to about 1600 px, strip location data, never save to gallery).

---

## 8. Registry (living document)

Check here before building any component and match its classes. After building one, change its status to **Built**, add the date and the real file path, and paste the exact classes used. Nothing is built yet: every row below is the **specified pattern**, not existing code.

Paths are relative to `apps/web/` unless stated. Base column names the shadcn/ui primitive to start from.

| Component | Planned file | Base | Status | Key classes / notes |
| --- | --- | --- | --- | --- |
| AppShell | `apps/web/components/layout/AppShell.tsx` | custom | Built (2026-12-17) | `min-h-screen bg-background flex` |
| Sidebar | `apps/web/components/layout/Sidebar.tsx` | custom | Built (2026-12-17) | `w-64 bg-surface border-r border-border`; active `bg-primary-subtle text-primary border-l-[3px] border-highlight`; inactive `text-text-secondary hover:bg-surface-secondary` |
| Header | `apps/web/components/layout/Header.tsx` | custom | Built (2026-12-17) | `sticky top-0 z-40 h-14 bg-surface border-b border-border px-4 md:px-6 flex items-center justify-between gap-4` |
| ScopeLabel | `apps/web/components/layout/ScopeLabel.tsx` | Badge | Built (2026-12-17) | `bg-primary-subtle text-primary rounded-full px-2 py-0.5 text-xs font-medium` |
| ThemeToggle | `apps/web/components/layout/ThemeToggle.tsx` | Button (ghost) | Built (2026-12-17) | `useSyncExternalStore` + `localStorage` try/catch |
| PageHeader | `apps/web/components/layout/PageHeader.tsx` | custom | Built (2026-12-17) | title `text-2xl font-semibold leading-8 text-text-primary`; subtitle `text-xs text-text-muted` |
| Card | `apps/web/components/ui/card.tsx` | Card | Built (2026-12-17) | `bg-surface border border-border rounded-xl p-4 md:p-6 shadow-card` |
| StatCard | `apps/web/components/dashboard/StatCard.tsx` | Card | Built (2026-12-17) | `p-5`; number `text-3xl font-semibold tabular-nums`; label `text-sm text-text-secondary` |
| RecentActivityCard | `apps/web/components/dashboard/RecentActivityCard.tsx` | Card | Built (2026-12-17) | `divide-y divide-border` rows with `tabular-nums` timestamp, description, and `StatusBadge` |
| Button | `apps/web/components/ui/button.tsx` | Button | Built (2026-12-17) | `primary`, `secondary`, `ghost`, `destructive` variants; `focus-visible:ring-2 focus-visible:ring-highlight` |
| Input / Select / Textarea | `apps/web/components/ui/{input,select,textarea}.tsx` | Input / Select / Textarea | Built (2026-12-17) | `bg-surface border border-border-strong rounded-md px-3 py-2 text-sm text-text-primary` |
| StatusBadge | `apps/web/components/ui/StatusBadge.tsx` | Badge | Built (2026-12-17) | takes `domain` + `value`, reads Part 3 mapping table, renders icon + label |
| SeverityBadge | `apps/web/components/issues/SeverityBadge.tsx` | Badge | Built (2026-12-17) | critical is solid `bg-danger text-primary-foreground` |
| DataTable | `apps/web/components/ui/DataTable.tsx` | Table + TanStack | Built (2026-12-17) | `bg-surface-secondary` header, `border-b border-border` rows, stacked mobile cards, cursor pagination |
| CursorPagination | `apps/web/components/ui/CursorPagination.tsx` | Button | Built (2026-12-17) | Previous / Next secondary buttons, no page numbers |
| AttendanceBar | `apps/web/components/attendance/AttendanceBar.tsx` | custom | Built (2026-12-17) | `h-1 rounded-full bg-border`; fill by configured thresholds |
| EmptyState | `apps/web/components/ui/EmptyState.tsx` | custom | Built (2026-12-17) | centered `text-text-muted py-12`, icon, title, optional description & CTA |
| ErrorState | `apps/web/components/ui/ErrorState.tsx` | custom | Built (2026-12-17) | message + Retry button + request ID in `text-xs text-text-muted tabular-nums` |
| Skeleton | `apps/web/components/ui/skeleton.tsx` | Skeleton | Built (2026-12-17) | `bg-surface-secondary animate-pulse rounded-md` |
| ConfirmDialog | `apps/web/components/ui/ConfirmDialog.tsx` | AlertDialog | Built (2026-12-17) | destructive confirm button uses `destructive` variant |
| ReasonDialog | `apps/web/components/ui/ReasonDialog.tsx` | Dialog | Built (2026-12-17) | required textarea with minimum length (20); used for overrides and rules |
| Toast | `apps/web/app/layout.tsx` (`sonner`) | Sonner | Built (2026-12-17) | `Toaster position="top-right" duration={4000}`; no names or incident details |
| OfflineBanner | `apps/web/components/attendance/OfflineBanner.tsx` | Alert | Built (2026-12-17) | `bg-warning-bg text-warning rounded-lg px-4 py-2`, shows unsynced count |
| ScannerPanel | `features/attendance/ScannerPanel.tsx` | custom | Planned | camera view + manual input fallback; see Part 6 Scanner screens |
| StudentPhotoCard | `features/attendance/StudentPhotoCard.tsx` | Card | Planned | large photo, name, register number, result pill |
| RosterList | `features/attendance/RosterList.tsx` | custom | Planned | scanned/unscanned rows, counter chips |
| GateResult | `apps/web/components/cards/GateResult.tsx` | custom | Built (2026-12-17) | full-width status panel; name, photo, validity only (`success-bg` / `danger-bg`) |
| IssueTimeline | `apps/web/components/issues/IssueTimeline.tsx` | custom | Built (2026-12-17) | concentric dots: 16px ring `*-bg`, 8px dot `*` color |
| EvidenceGallery | `apps/web/components/issues/EvidenceGallery.tsx` | Dialog | Built (2026-12-17) | thumbnails via `/api/v1/evidence/:id` stream, view logged |
| DeadlineChip | `apps/web/components/issues/DeadlineChip.tsx` | Badge | Built (2026-12-17) | `text-danger` when overdue, `Escalated` badge when flagged |
| StatutoryNotice | `apps/web/components/issues/StatutoryNotice.tsx` | Alert | Built (2026-12-17) | `bg-info-bg text-info rounded-lg p-3` |
| ChartCard | `apps/web/components/dashboard/ChartCard.tsx` | Card + Recharts | Built (2026-12-17) | `var(--chart-1)` bars, dashed `var(--chart-grid)`, `var(--chart-axis)` 12px, table alternative |
| LoginCard | `apps/web/app/(auth)/login/page.tsx` | Card | Built (2026-12-17) | split-screen Academic Navy hero + Login ID/Password + TOTP + forced password change |

Mobile widgets (paths relative to `apps/mobile/lib/`): `core/theme/app_theme.dart` (Part 7), `features/attendance/presentation/scanner_screen.dart`, `features/gate/presentation/gate_result_card.dart`, `features/cards/presentation/temp_pass_card.dart` (QR that refreshes every 60 seconds), `core/sync/offline_banner.dart`. All Planned.

### Entry template (copy for each new component)

```
#### ComponentName
- **File:** path
- **Built:** YYYY-MM-DD
- **Base:** shadcn primitive or custom
- **Classes:** exact class strings per part
- **Tokens used:** list
- **States covered:** loading / empty / error / disabled / focus
- **Notes:** pattern notes, accessibility, mobile behavior
```

---

## 9. Invariants

- Every color comes from a token. No hex in components, no raw Tailwind palette, no `tailwind.config.ts` colors.
- Light and dark must both work; test every new component in both.
- Status is never color-only: icon + label always.
- `highlight` (sky) is never used for text on white; links use `primary`.
- Inter everywhere; one font weight per element; no gradients on cards.
- Cards are `surface`; color lives inside cards.
- Borders default to `border-border`; inputs use `border-border-strong`.
- Every screen has loading, empty and error states; lists use cursor pagination.
- Dates display in Asia/Kolkata; attendance maths comes from the API only.
- No student names or incident details in titles, URLs, toasts or push text.
- Update the Registry (Part 8) after every component.
