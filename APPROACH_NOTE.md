# Approach Note — RosterIQ

## Problem Understanding
D2C customer experience operations require balancing heterogeneous client SLAs (365-day support vs holiday/Sunday-observing processes, single-employee accounts vs shared multi-employee queues) against human constraints (weekly offs, approved leaves, comp-offs, skill eligibility, and daily workload limits). A spreadsheet or plain calendar fails because editing one person's off-day creates hidden downstream coverage gaps across multiple brands and processes.

## System Architecture
- **Next.js 16 App Router + TypeScript:** Server Components hydrate initial state (`force-dynamic`) while Route Handlers (`/api/*`) validate all mutations with Zod and execute scheduling, simulation, and export logic server-side.
- **Storage Layer (`src/lib/db/store.ts`):** Uses `@supabase/supabase-js` with `SUPABASE_SERVICE_ROLE_KEY` in production (server-only) and a local JSON relational store (`.local-db/rosteriq.json`) when Supabase env vars are unconfigured during offline development/testing.

## Database Design
18 relational PostgreSQL tables (`supabase/migrations/001_initial_schema.sql`) separate organizational structure (`pods`, `employees`, `processes`, `employee_skills`), client schedules (`holiday_calendars`, `public_holidays`, `brands`, `brand_processes`, `working_rules`, `employee_assignments`), availability (`employee_availability`, `leave_requests`), versioned rosters (`roster_periods`, `roster_entries`, `roster_assignments`), and simulations (`simulation_scenarios`, `simulation_changes`, `audit_logs`). Published `roster_periods` are immutable; regenerating creates a new draft version.

## Scheduling Algorithm & Conflict Detection
- **Generator (`src/lib/scheduling/generator.ts`):** Resolves per-date `(brand, process)` staffing demand, locks approved leaves/comp-offs, assigns weekly offs via bounded backtracking per pod/week (staggering shared-process staff and prioritizing client SLA when no backup exists), and allocates primary/shared staff before drawing from qualified backups.
- **Independent Validator (`src/lib/scheduling/validator.ts`):** Audits every entry and `(brand, process, date)` cell for hard violations (`COVERAGE_GAP`, `LEAVE_CONFLICT`, `UNQUALIFIED_ASSIGNMENT`, `INCOMPATIBLE_SHIFT_OR_OVERLAP`, `OVER_CAPACITY`) and soft/fairness warnings (`WEEKLY_OFF_PREFERENCE_MISSED`, `CONSECUTIVE_WORK_DAYS_EXCEEDED`, `SINGLE_EMPLOYEE_DEPENDENCY`, `UNNECESSARY_ASSIGNMENT_ON_HOLIDAY`).

## Backup Recommendation Approach (`src/lib/scheduling/simulator.ts`)
When a simulated absence, weekly-off swap, or staffing hike creates a gap, candidates are filtered strictly (active, qualified in `employee_skills`, not on leave/comp-off/weekly off, shift-compatible, and within `max_daily_workload` + `max_concurrent_processes`) and ranked deterministically by skill proficiency, pod affinity, remaining capacity headroom, and standby status. If zero eligible candidates exist, the system explicitly marks `manual_intervention_required`.

## Key Technical Decisions & Limitations
- Deterministic constraint + backtracking logic was chosen over black-box heuristics so every conflict and backup ranking is explainable and reproducible.
- All hard constraints gate roster publication and simulation application; managers retain final approval over leave decisions, manual overrides, and publishing.
- Limitations: single-month horizon per roster run (no cross-month streak carry-over yet) and single-role manager workspace (role-based Supabase Auth is a natural next step).
