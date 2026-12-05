# RosterIQ — Intelligent Workforce & Business Continuity Platform

**Tagline:** Intelligent Workforce & Business Continuity.

RosterIQ is a full-stack workforce scheduling, SLA coverage validation, and business continuity platform built for multi-brand D2C customer experience operations. Rather than acting as a static calendar, it models operational pods, brand- and process-specific working calendars, employee skill matrices, capacity limits, and availability overrides to deterministically generate, validate, and simulate monthly rosters.

---

## Live Deployment & Repository

- **Live Application URL:** https://rosteriq-workforce-management.vercel.app
- **GitHub Repository:** https://github.com/Shravaniinaik/RoasterIQ
- **Demo Walkthrough Video:** [`demo/rosteriq-demo-walkthrough.mp4`](https://github.com/Shravaniinaik/RoasterIQ/blob/main/demo/rosteriq-demo-walkthrough.mp4) *(2m 50s live production walkthrough across all 8 modules)*

---

## Problem Statement

Customer experience operations teams manage 30+ specialists across multiple operational pods and D2C client brands with heterogeneous schedules:
- ~80% of brands rely on a single dedicated employee managing all assigned processes (Customer Support, Abandoned Cart Conversions, Non-Delivery Reports, Retention).
- ~20% of brands have 2–3 specialists handling distinct or shared processes.
- Operating calendars differ even within the same brand (e.g., Customer Support 365 days/year while ACC & NDR observe Sundays and public holidays off).
- A single weekly off or approved leave can leave an entire client account uncovered unless cross-trained backup capacity is evaluated accurately.

---

## Key Features

1. **Overview Dashboard (`/`)**: Live KPI calculations (32 staff, 10 brands, 5 pods, 5 processes, roster completion, required SLA coverage %, pending leaves, critical gaps), interactive Daily Coverage Heatmap, Brand Coverage Overview, Resource Utilisation chart (Recharts), Weekly-Off Fairness metrics, Single-Employee Dependency alerts, and clickable alerts.
2. **People & Pods (`/people`)**: Employee & Pod CRUD, pod lead assignment, process skill proficiency matrix (`primary`, `backup`, `trainee`), daily workload & concurrent process caps, weekly-off preferences, search/filter/sort/pagination, employee profile schedule view, and historical-record delete protection (enforces deactivation over deletion).
3. **Brands & Processes (`/brands`)**: Brand & configurable process CRUD, operating calendar presets (`365_days`, `daily_except_holidays`, `sundays_and_holidays_off`, `mon_to_fri`, `custom`), per-process schedule overrides, minimum daily staffing rules, holiday calendar mapping, and employee-brand-process allocation.
4. **Availability & Leave (`/availability`)**: Leave request intake & manager approval/rejection, comp-offs, employee availability overrides, multiple public holiday calendars, and a Monthly Availability Calendar distinguishing brand public holidays from employee weekly offs and leaves. Approved changes automatically trigger roster revalidation.
5. **Monthly Roster Planner (`/roster`)**: Deterministic monthly roster generation & draft regeneration (preserving published baselines via versioning), **5 stakeholder perspectives** (Company-wide, Pod-wise, Brand-wise, Process-wise, Employee-wise), interactive desktop grid + mobile employee card view, manual cell editing with live revalidation, publication gating on hard conflicts, and **CSV + Excel (`.xlsx`)** export.
6. **Coverage & Risk Center (`/risk-center`)**: Interactive daily coverage heatmap with click-to-inspect brand/process breakdown (required vs assigned vs available vs shortfall), human-readable conflict diagnostics with direct links to affected brands/rosters/simulator, and severity/pod/brand/date filters.
7. **What-If Continuity Simulator (`/simulator`)**: Sandbox simulation for 6 change types (employee leave, unavailability, weekly-off change, new brand requirement, minimum staffing hike, employee reassignment), original vs simulated comparison, **deterministic ranked Backup Recommendation Engine**, one-click backup staging, and full validation before applying changes.
8. **Insights & Reports (`/reports`)**: Real-time Recharts analytics for Brand Coverage %, Process Coverage Trends, Employee Workload Utilisation, Weekly-Off Fairness Distribution, Single-Employee Dependency analysis, and CSV / Excel export.

---

## Technology Stack

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Lucide Icons, Recharts
- **Backend:** Next.js Server Components & Route Handlers (`/api/*`) with Zod validation
- **Database:** Hosted PostgreSQL (Neon PostgreSQL in production via `pg` adapter; also 100% compatible with Supabase PostgreSQL via `@supabase/supabase-js` + RLS migration, plus local JSON fallback `.local-db/rosteriq.json` for offline dev)
- **Export:** ExcelJS (`.xlsx` multi-sheet workbooks) & RFC-4180 CSV
- **Testing:** Vitest (unit & scheduling scenario suite) + Browser QA across 1440px, 1024px, 768px, 390px, and 360px
- **Hosting:** Vercel (`https://rosteriq-workforce-management.vercel.app`) + Neon PostgreSQL

---

## Application Architecture & Database Schema

### Schema (`supabase/migrations/001_initial_schema.sql`)
18 relational tables with foreign keys, check constraints, unique indexes, `updated_at` triggers, and RLS policies:
- **Org & Capabilities:** `pods`, `employees`, `processes`, `employee_skills`
- **Client Rules & Calendars:** `holiday_calendars`, `public_holidays`, `brands`, `brand_processes`, `working_rules`, `employee_assignments`
- **Availability:** `employee_availability`, `leave_requests`
- **Versioned Rosters:** `roster_periods`, `roster_entries`, `roster_assignments`
- **Continuity Simulation & Audit:** `simulation_scenarios`, `simulation_changes`, `audit_logs`

### Scheduling & Validation Engine (`src/lib/scheduling/`)
- `calendar.ts`: Resolves per-brand and per-process operating calendars, holiday calendars, day-specific minimum staffing, and shift window compatibility.
- `generator.ts`: Deterministic two-phase constraint-based solver:
  1. **Weekly-off planning with bounded backtracking** per pod/week: prioritizes non-operating days, avoids colliding offs on shared processes, checks pod backup availability, and enforces mandatory client SLA over weekly-off preferences when no backup exists.
  2. **Daily allocation**: assigns dedicated/primary/shared staff first, verifies hard constraints (leave/comp-off, skill eligibility, shift window compatibility, daily workload & concurrent process caps), and fills remaining slots from a deterministically ranked backup pool.
- `validator.ts`: Independent auditor checking all hard constraints (`COVERAGE_GAP`, `LEAVE_CONFLICT`, `UNQUALIFIED_ASSIGNMENT`, `INCOMPATIBLE_SHIFT_OR_OVERLAP`, `OVER_CAPACITY`) and soft risks (`WEEKLY_OFF_PREFERENCE_MISSED`, `CONSECUTIVE_WORK_DAYS_EXCEEDED`, `SINGLE_EMPLOYEE_DEPENDENCY`, `UNNECESSARY_ASSIGNMENT_ON_HOLIDAY`).
- `simulator.ts`: Isolated scenario runner supporting all 6 change types, diff calculation, ranked backup candidate scoring, and pre-apply validation.

---

## Setup, Migrations, Seeding & Local Development

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env.local` and fill in your Supabase project credentials:
```bash
cp .env.example .env.local
```
Variables in `.env.example`:
- `NEXT_PUBLIC_SUPABASE_URL` — Supabase project URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Supabase public anon key
- `SUPABASE_SERVICE_ROLE_KEY` — Server-only service role key (never exposed to client components)
- `ROSTERIQ_STORAGE_MODE` — Leave empty in production; set `local` for offline local-file dev mode

### 3. Apply database migrations & seed realistic demo data
1. Run `supabase/migrations/001_initial_schema.sql` in the Supabase SQL Editor (or via `supabase db push`).
2. Seed the idempotent dataset (32 employees, 5 pods, 10 brands, 5 processes, 2 holiday calendars, leaves, and Nov/Dec 2026 rosters) either via `POST /api/health` or automatically on the first application load when the database is empty.

### 4. Run locally & execute tests
```bash
npm run dev       # Start local dev server at http://localhost:3000
npm run typecheck # TypeScript check
npm run lint      # ESLint check
npm test          # Vitest scheduling, analytics, and export test suite
npm run build     # Production build
```

---

## Assessment Questions — Our Approach

### 1. How did you model employees, brands, processes, pods and their relationships?
We modeled each entity as a normalized PostgreSQL table with explicit many-to-many junction tables rather than embedding arrays or denormalized strings:
- `pods` group `employees` and `brands`, with `pods.lead_employee_id` referencing `employees.id`.
- `employee_skills` maps `employees` to `processes` with proficiency (`primary`, `backup`, `trainee`).
- `brand_processes` maps `brands` to active `processes` with `min_daily_staff` and optional `workload_weight` overrides.
- `working_rules` supports both a brand-level default rule (`process_id IS NULL`) and process-level overrides (`process_id IS NOT NULL`), decoupling a brand's operating calendar from individual employees.
- `employee_assignments` links `(employee_id, brand_id, process_id)` with assignment roles (`dedicated`, `primary`, `shared`, `backup`) and `shift_window`.

### 2. How does your system generate a roster and determine whether it satisfies the required constraints?
`generateMonthlyRoster()` executes a deterministic two-phase algorithm:
1. It computes daily requirements for every active `(brand, process)` using `resolveBrandProcessDayRequirement()`, locks hard unavailability (`leave_requests` + `employee_availability`), and assigns one weekly off per week per employee via bounded backtracking over pod clusters so shared processes never lose minimum staffing simultaneously.
2. It allocates primary/shared employees day by day while checking skill qualification, shift compatibility, `max_daily_workload`, and `max_concurrent_processes`, and draws from qualified backups when needed.
After generation, an **independent** function `validateRosterPeriod()` audits the resulting `roster_entries` and `roster_assignments` from scratch. A roster is marked `is_valid = true` (and eligible for publication) **only** when `hard_conflict_count === 0`.

### 3. How did you handle the difference between single-resource brands and brands with multiple employees?
Both use the same relational model (`brand_processes` + `employee_assignments`), while the scheduling and risk engines evaluate them differently:
- **Single-employee brands (80% of our 10 brands):** When evaluating a weekly off or leave for the sole assigned specialist, the generator checks whether a cross-trained colleague in the same pod has matching skills and remaining capacity. If no backup exists, mandatory SLA coverage takes priority over weekly-off placement (generating a soft warning instead of silently breaking client coverage), and `validateRosterPeriod()` flags the brand in `single_employee_dependencies` with its exact qualified backup count.
- **Multi-employee brands (20%):** Our seed includes both **Trellis & Co.** (3 specialists owning separate processes with different operating calendars) and **Apexia Tech** (2 specialists sharing `CS` with weekday min-staff 2 / Sunday min-staff 1, plus a 3rd specialist on `NDR`/`VIP`). Backtracking staggers their weekly offs so minimum daily staffing stays satisfied.

### 4. What happens when an employee manages all processes for a brand but is unavailable on a required working day?
When an employee managing all processes for a brand (e.g., Priya Sharma on 365-day **Velora Botanics**) has approved leave or becomes unavailable on a required day:
1. The system marks the employee unavailable (never forcing work on approved leave) and clears their process allocations on that date.
2. During generation or simulation, the backup pool searches for active, qualified, non-conflicting colleagues with remaining capacity.
3. If backups cover some or all processes, they are flagged as `is_backup_fill = true`; for any uncovered process, `validateRosterPeriod()` emits a specific `COVERAGE_GAP` conflict naming the brand, process, date, sole owner's absence reason, and backup status—and the What-If Simulator ranks eligible replacements (or explicitly states `Manual intervention required`).

### 5. How does your system handle conflicting requirements or insufficient staffing?
RosterIQ never hides or silently overrides hard constraints. Instead:
- Hard constraints (approved leave, unqualified skills, incompatible shift windows, exceeded workload capacity, unmet `min_daily_staff`) immediately set `is_valid = false`, increment `hard_conflict_count`, and block the **Publish** button in `/roster` and **Apply Validated Changes** in `/simulator`.
- Every conflict includes an actionable message and `resolution_hint` surfaced in the Overview Dashboard, Roster Planner banner, and Coverage & Risk Center.
- Soft constraints (missed weekly-off preference, 7+ consecutive work days, single-employee dependency exposure) are tracked as `warning`/`info` alerts without falsely invalidating feasible coverage.

### 6. Which parts of the process did you automate, and which did you leave under human control? Why?
- **Automated:** Monthly constraint-based draft generation, weekly-off staggering, operating-calendar & holiday resolution, independent hard/soft validation, roster impact revalidation on leave approval, and deterministic backup candidate scoring/ranking.
- **Human-controlled:** Leave approvals/rejections, manual cell overrides, accepting/staging backup recommendations in the What-If Simulator, overriding brand/process operating rules, and final roster publication. Operational managers carry client accountability and context (e.g., temporary client exceptions or cross-pod swaps) that shouldn't be auto-published without sign-off.

### 7. If the company doubled its team and brand count, what would you change about your solution?
At 60+ employees and 20+ brands (~2,000+ daily cells/month):
1. Move roster generation and simulation execution to background job queues (e.g., Supabase Edge Functions / Inngest) with progress polling rather than synchronous HTTP request handlers.
2. Replace bounded pod-cluster backtracking with an ILP/CP-SAT solver microservice (e.g., OR-Tools) if multi-shift and cross-pod constraints grow dense.
3. Scope database queries in `/api/workspace` by selected `(year, month)` and paginate roster entries server-side instead of loading all historical periods at once.

### 8. If you had one additional week to work on this, what would you improve first?
1. Add role-based authentication (Pod Lead vs Operations Manager vs Agent self-service) backed by Supabase Auth and per-pod RLS policies.
2. Add multi-week rolling fairness lookback (comparing prior-month consecutive workdays across month boundaries, e.g., Nov 30 -> Dec 1) and automated email/Slack notifications when a published roster is amended.
3. Add a multi-scenario comparison matrix in `/simulator` to compare two staffing plans side-by-side before selecting one.

---

## Known Assumptions & Limitations

- Fictional demo employee names, codes, and placeholder `@demo.rosteriq.local` emails are used throughout.
- Shift compatibility models three windows (`full_day`, `morning`, `evening`), treating `morning` and `evening` as mutually exclusive on the same day alongside numeric `max_daily_workload` and `max_concurrent_processes` limits.
- Cross-month consecutive-day streak detection evaluates within the active calendar month boundary (`1..daysInMonth`).
