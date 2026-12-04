-- RosterIQ PostgreSQL Schema (Supabase Migration 001)
-- Intelligent Workforce & Business Continuity Platform

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Shared updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. Operational Pods (lead_employee_id FK added after employees table)
CREATE TABLE IF NOT EXISTS public.pods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  lead_employee_id UUID NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Employees
CREATE TABLE IF NOT EXISTS public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NULL,
  pod_id UUID NOT NULL REFERENCES public.pods(id) ON DELETE RESTRICT,
  role TEXT NOT NULL CHECK (role IN ('agent', 'senior_specialist', 'pod_lead', 'operations_manager')),
  employment_status TEXT NOT NULL DEFAULT 'active' CHECK (employment_status IN ('active', 'inactive')),
  preferred_weekly_off_day SMALLINT NULL CHECK (preferred_weekly_off_day BETWEEN 0 AND 6),
  max_daily_workload INTEGER NOT NULL DEFAULT 100 CHECK (max_daily_workload BETWEEN 20 AND 300),
  max_concurrent_processes INTEGER NOT NULL DEFAULT 3 CHECK (max_concurrent_processes BETWEEN 1 AND 8),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.pods
  DROP CONSTRAINT IF EXISTS pods_lead_employee_id_fkey;
ALTER TABLE public.pods
  ADD CONSTRAINT pods_lead_employee_id_fkey
  FOREIGN KEY (lead_employee_id) REFERENCES public.employees(id) ON DELETE SET NULL;

-- 3. Operational Processes
CREATE TABLE IF NOT EXISTS public.processes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  default_workload_weight INTEGER NOT NULL DEFAULT 35 CHECK (default_workload_weight BETWEEN 5 AND 150),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Employee Skills (Process eligibility)
CREATE TABLE IF NOT EXISTS public.employee_skills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  process_id UUID NOT NULL REFERENCES public.processes(id) ON DELETE CASCADE,
  proficiency_level TEXT NOT NULL DEFAULT 'primary' CHECK (proficiency_level IN ('primary', 'backup', 'trainee')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (employee_id, process_id)
);

-- 5. Holiday Calendars
CREATE TABLE IF NOT EXISTS public.holiday_calendars (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  region TEXT NOT NULL DEFAULT 'Global',
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Public Holidays
CREATE TABLE IF NOT EXISTS public.public_holidays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  holiday_calendar_id UUID NULL REFERENCES public.holiday_calendars(id) ON DELETE CASCADE,
  holiday_date DATE NOT NULL,
  name TEXT NOT NULL,
  is_optional BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_public_holidays_cal_date
  ON public.public_holidays (holiday_calendar_id, holiday_date)
  WHERE holiday_calendar_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_public_holidays_global_date
  ON public.public_holidays (holiday_date)
  WHERE holiday_calendar_id IS NULL;

-- 7. Brands
CREATE TABLE IF NOT EXISTS public.brands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  pod_id UUID NOT NULL REFERENCES public.pods(id) ON DELETE RESTRICT,
  holiday_calendar_id UUID NULL REFERENCES public.holiday_calendars(id) ON DELETE SET NULL,
  tier TEXT NOT NULL DEFAULT 'standard' CHECK (tier IN ('standard', 'priority', 'enterprise')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Brand Processes
CREATE TABLE IF NOT EXISTS public.brand_processes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id UUID NOT NULL REFERENCES public.brands(id) ON DELETE CASCADE,
  process_id UUID NOT NULL REFERENCES public.processes(id) ON DELETE RESTRICT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  min_daily_staff INTEGER NOT NULL DEFAULT 1 CHECK (min_daily_staff BETWEEN 0 AND 20),
  workload_weight INTEGER NULL CHECK (workload_weight BETWEEN 5 AND 150),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (brand_id, process_id)
);

-- 9. Working Rules (Brand default if process_id IS NULL, or Process override if process_id IS NOT NULL)
CREATE TABLE IF NOT EXISTS public.working_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id UUID NOT NULL REFERENCES public.brands(id) ON DELETE CASCADE,
  process_id UUID NULL REFERENCES public.processes(id) ON DELETE CASCADE,
  rule_type TEXT NOT NULL CHECK (rule_type IN ('365_days', 'daily_except_holidays', 'sundays_and_holidays_off', 'mon_to_fri', 'custom')),
  operating_days SMALLINT[] NOT NULL DEFAULT ARRAY[0,1,2,3,4,5,6],
  observe_public_holidays BOOLEAN NOT NULL DEFAULT FALSE,
  min_staff_weekday INTEGER NOT NULL DEFAULT 1 CHECK (min_staff_weekday BETWEEN 0 AND 20),
  min_staff_saturday INTEGER NOT NULL DEFAULT 1 CHECK (min_staff_saturday BETWEEN 0 AND 20),
  min_staff_sunday INTEGER NOT NULL DEFAULT 1 CHECK (min_staff_sunday BETWEEN 0 AND 20),
  day_specific_min_staff JSONB NOT NULL DEFAULT '{}'::jsonb,
  shift_window TEXT NOT NULL DEFAULT 'full_day' CHECK (shift_window IN ('full_day', 'morning', 'evening')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_working_rules_brand_default
  ON public.working_rules (brand_id)
  WHERE process_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_working_rules_brand_process
  ON public.working_rules (brand_id, process_id)
  WHERE process_id IS NOT NULL;

-- 10. Employee Assignments (Employee <-> Brand <-> Process)
CREATE TABLE IF NOT EXISTS public.employee_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  brand_id UUID NOT NULL REFERENCES public.brands(id) ON DELETE CASCADE,
  process_id UUID NOT NULL REFERENCES public.processes(id) ON DELETE CASCADE,
  assignment_role TEXT NOT NULL DEFAULT 'primary' CHECK (assignment_role IN ('dedicated', 'primary', 'shared', 'backup')),
  shift_window TEXT NOT NULL DEFAULT 'full_day' CHECK (shift_window IN ('full_day', 'morning', 'evening')),
  allocation_percent INTEGER NULL CHECK (allocation_percent BETWEEN 5 AND 150),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (employee_id, brand_id, process_id)
);

-- 11. Employee Availability Overrides (day-specific availability / comp-off / weekly off overrides)
CREATE TABLE IF NOT EXISTS public.employee_availability (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  availability_date DATE NOT NULL,
  availability_type TEXT NOT NULL CHECK (availability_type IN ('available', 'unavailable', 'weekly_off_override', 'comp_off', 'holiday_work_approved')),
  reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (employee_id, availability_date)
);

-- 12. Leave Requests
CREATE TABLE IF NOT EXISTS public.leave_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  leave_type TEXT NOT NULL CHECK (leave_type IN ('planned_leave', 'sick_leave', 'comp_off', 'emergency_leave')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  reason TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT NULL,
  reviewed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_date >= start_date)
);

-- 13. Roster Periods (Versioned monthly rosters preserving published history)
CREATE TABLE IF NOT EXISTS public.roster_periods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  year INTEGER NOT NULL CHECK (year BETWEEN 2020 AND 2100),
  month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
  version INTEGER NOT NULL DEFAULT 1,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'validated', 'published', 'archived')),
  is_valid BOOLEAN NOT NULL DEFAULT FALSE,
  coverage_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  hard_conflict_count INTEGER NOT NULL DEFAULT 0,
  soft_conflict_count INTEGER NOT NULL DEFAULT 0,
  validation_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at TIMESTAMPTZ NULL,
  published_by TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (year, month, version)
);

-- 14. Roster Entries (One row per employee per day in a roster period)
CREATE TABLE IF NOT EXISTS public.roster_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  roster_period_id UUID NOT NULL REFERENCES public.roster_periods(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  roster_date DATE NOT NULL,
  day_status TEXT NOT NULL CHECK (day_status IN ('working', 'weekly_off', 'leave', 'comp_off', 'holiday', 'not_required')),
  total_workload INTEGER NOT NULL DEFAULT 0,
  is_manual_override BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (roster_period_id, employee_id, roster_date)
);

-- 15. Roster Assignments (Brand+Process allocations for a working roster entry)
CREATE TABLE IF NOT EXISTS public.roster_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  roster_entry_id UUID NOT NULL REFERENCES public.roster_entries(id) ON DELETE CASCADE,
  roster_period_id UUID NOT NULL REFERENCES public.roster_periods(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  roster_date DATE NOT NULL,
  brand_id UUID NOT NULL REFERENCES public.brands(id) ON DELETE RESTRICT,
  process_id UUID NOT NULL REFERENCES public.processes(id) ON DELETE RESTRICT,
  shift_window TEXT NOT NULL DEFAULT 'full_day' CHECK (shift_window IN ('full_day', 'morning', 'evening')),
  workload_units INTEGER NOT NULL DEFAULT 35,
  is_backup_fill BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (roster_period_id, employee_id, roster_date, brand_id, process_id)
);

-- 16. Simulation Scenarios
CREATE TABLE IF NOT EXISTS public.simulation_scenarios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  base_roster_period_id UUID NOT NULL REFERENCES public.roster_periods(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'applied', 'discarded')),
  impact_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 17. Simulation Changes
CREATE TABLE IF NOT EXISTS public.simulation_changes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scenario_id UUID NOT NULL REFERENCES public.simulation_scenarios(id) ON DELETE CASCADE,
  change_type TEXT NOT NULL CHECK (change_type IN (
    'employee_leave',
    'employee_unavailable',
    'weekly_off_change',
    'new_brand_requirement',
    'increase_min_staff',
    'reassign_employee'
  )),
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 18. Audit Logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  actor TEXT NOT NULL DEFAULT 'operations_manager',
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for query performance
CREATE INDEX IF NOT EXISTS idx_employees_pod ON public.employees(pod_id);
CREATE INDEX IF NOT EXISTS idx_brands_pod ON public.brands(pod_id);
CREATE INDEX IF NOT EXISTS idx_assignments_emp ON public.employee_assignments(employee_id);
CREATE INDEX IF NOT EXISTS idx_assignments_brand ON public.employee_assignments(brand_id);
CREATE INDEX IF NOT EXISTS idx_availability_emp_date ON public.employee_availability(employee_id, availability_date);
CREATE INDEX IF NOT EXISTS idx_leave_requests_emp_status ON public.leave_requests(employee_id, status);
CREATE INDEX IF NOT EXISTS idx_roster_periods_ym ON public.roster_periods(year, month);
CREATE INDEX IF NOT EXISTS idx_roster_entries_period_date ON public.roster_entries(roster_period_id, roster_date);
CREATE INDEX IF NOT EXISTS idx_roster_assignments_period_date ON public.roster_assignments(roster_period_id, roster_date);
CREATE INDEX IF NOT EXISTS idx_roster_assignments_brand_date ON public.roster_assignments(brand_id, roster_date);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);

-- Triggers for updated_at
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'pods', 'employees', 'processes', 'holiday_calendars', 'brands',
    'brand_processes', 'working_rules', 'employee_assignments',
    'employee_availability', 'leave_requests', 'roster_periods',
    'roster_entries', 'simulation_scenarios'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl, tbl
    );
  END LOOP;
END $$;

-- Row Level Security (RLS)
-- All writes go through server-side Next.js API routes using SUPABASE_SERVICE_ROLE_KEY.
-- Public/anon access is strictly read-only on non-sensitive demo operational tables.
DO $$
DECLARE
  tbl TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    FOREACH tbl IN ARRAY ARRAY[
      'pods', 'employees', 'processes', 'employee_skills',
      'holiday_calendars', 'public_holidays', 'brands', 'brand_processes',
      'working_rules', 'employee_assignments', 'employee_availability',
      'leave_requests', 'roster_periods', 'roster_entries',
      'roster_assignments', 'simulation_scenarios', 'simulation_changes',
      'audit_logs'
    ] LOOP
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
      EXECUTE format('DROP POLICY IF EXISTS "demo_read_%I" ON public.%I;', tbl, tbl);
      IF tbl <> 'audit_logs' THEN
        EXECUTE format(
          'CREATE POLICY "demo_read_%I" ON public.%I FOR SELECT TO anon, authenticated USING (true);',
          tbl, tbl
        );
      END IF;
    END LOOP;
  END IF;
END $$;
