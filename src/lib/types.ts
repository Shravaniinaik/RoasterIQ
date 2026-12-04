export type EmployeeRole = "agent" | "senior_specialist" | "pod_lead" | "operations_manager";
export type EmploymentStatus = "active" | "inactive";
export type ProficiencyLevel = "primary" | "backup" | "trainee";
export type BrandTier = "standard" | "priority" | "enterprise";
export type WorkingRuleType =
  | "365_days"
  | "daily_except_holidays"
  | "sundays_and_holidays_off"
  | "mon_to_fri"
  | "custom";
export type ShiftWindow = "full_day" | "morning" | "evening";
export type AssignmentRole = "dedicated" | "primary" | "shared" | "backup";
export type AvailabilityType =
  | "available"
  | "unavailable"
  | "weekly_off_override"
  | "comp_off"
  | "holiday_work_approved";
export type LeaveType = "planned_leave" | "sick_leave" | "comp_off" | "emergency_leave";
export type LeaveStatus = "pending" | "approved" | "rejected" | "cancelled";
export type RosterPeriodStatus = "draft" | "validated" | "published" | "archived";
export type DayStatus =
  | "working"
  | "weekly_off"
  | "leave"
  | "comp_off"
  | "holiday"
  | "not_required";

export interface Pod {
  id: string;
  code: string;
  name: string;
  description: string;
  lead_employee_id: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Employee {
  id: string;
  employee_code: string;
  full_name: string;
  email: string | null;
  pod_id: string;
  role: EmployeeRole;
  employment_status: EmploymentStatus;
  preferred_weekly_off_day: number | null; // 0=Sun..6=Sat
  max_daily_workload: number; // default 100
  max_concurrent_processes: number; // default 3
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface OperationalProcess {
  id: string;
  code: string;
  name: string;
  description: string;
  default_workload_weight: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface EmployeeSkill {
  id: string;
  employee_id: string;
  process_id: string;
  proficiency_level: ProficiencyLevel;
  created_at: string;
}

export interface HolidayCalendar {
  id: string;
  code: string;
  name: string;
  region: string;
  description: string;
  created_at: string;
  updated_at: string;
}

export interface PublicHoliday {
  id: string;
  holiday_calendar_id: string | null;
  holiday_date: string; // YYYY-MM-DD
  name: string;
  is_optional: boolean;
  created_at: string;
}

export interface Brand {
  id: string;
  code: string;
  name: string;
  pod_id: string;
  holiday_calendar_id: string | null;
  tier: BrandTier;
  is_active: boolean;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface BrandProcess {
  id: string;
  brand_id: string;
  process_id: string;
  is_active: boolean;
  min_daily_staff: number;
  workload_weight: number | null;
  created_at: string;
  updated_at: string;
}

export interface WorkingRule {
  id: string;
  brand_id: string;
  process_id: string | null;
  rule_type: WorkingRuleType;
  operating_days: number[]; // 0..6
  observe_public_holidays: boolean;
  min_staff_weekday: number;
  min_staff_saturday: number;
  min_staff_sunday: number;
  day_specific_min_staff: Record<string, number>;
  shift_window: ShiftWindow;
  created_at: string;
  updated_at: string;
}

export interface EmployeeAssignment {
  id: string;
  employee_id: string;
  brand_id: string;
  process_id: string;
  assignment_role: AssignmentRole;
  shift_window: ShiftWindow;
  allocation_percent: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface EmployeeAvailability {
  id: string;
  employee_id: string;
  availability_date: string; // YYYY-MM-DD
  availability_type: AvailabilityType;
  reason: string;
  created_at: string;
  updated_at: string;
}

export interface LeaveRequest {
  id: string;
  employee_id: string;
  leave_type: LeaveType;
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
  status: LeaveStatus;
  reason: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export type ConflictSeverity = "critical" | "warning" | "info";
export type ConflictCode =
  | "COVERAGE_GAP"
  | "LEAVE_CONFLICT"
  | "UNQUALIFIED_ASSIGNMENT"
  | "INCOMPATIBLE_SHIFT_OR_OVERLAP"
  | "OVER_CAPACITY"
  | "WEEKLY_OFF_PREFERENCE_MISSED"
  | "CONSECUTIVE_WORK_DAYS_EXCEEDED"
  | "SINGLE_EMPLOYEE_DEPENDENCY"
  | "UNNECESSARY_ASSIGNMENT_ON_HOLIDAY";

export interface SchedulingConflict {
  id: string;
  severity: ConflictSeverity;
  is_hard: boolean;
  code: ConflictCode;
  date: string | null;
  brand_id: string | null;
  brand_name: string | null;
  process_id: string | null;
  process_name: string | null;
  employee_id: string | null;
  employee_name: string | null;
  pod_id: string | null;
  required_staff?: number;
  actual_staff?: number;
  message: string;
  resolution_hint: string;
}

export interface DailyBrandProcessCoverage {
  date: string;
  brand_id: string;
  brand_name: string;
  pod_id: string;
  process_id: string;
  process_code: string;
  process_name: string;
  is_operating: boolean;
  is_holiday: boolean;
  holiday_name: string | null;
  required_staff: number;
  actual_staff: number;
  assigned_employee_ids: string[];
  available_assigned_count: number;
  gap: number; // max(0, required - actual)
  status: "covered" | "understaffed" | "uncovered" | "non_operating" | "holiday";
}

export interface ValidationSummary {
  is_valid: boolean;
  coverage_score: number; // 0..100
  total_required_slots: number;
  total_filled_slots: number;
  hard_conflict_count: number;
  soft_conflict_count: number;
  conflicts: SchedulingConflict[];
  single_employee_dependencies: Array<{
    brand_id: string;
    brand_name: string;
    pod_id: string;
    employee_id: string;
    employee_name: string;
    process_names: string[];
    qualified_backup_count: number;
  }>;
  daily_summary: Array<{
    date: string;
    required_slots: number;
    filled_slots: number;
    gap_slots: number;
    coverage_pct: number;
    status: "healthy" | "partial" | "critical" | "non_operating";
  }>;
}

export interface RosterPeriod {
  id: string;
  year: number;
  month: number;
  version: number;
  name: string;
  status: RosterPeriodStatus;
  is_valid: boolean;
  coverage_score: number;
  hard_conflict_count: number;
  soft_conflict_count: number;
  validation_summary: ValidationSummary;
  generated_at: string;
  published_at: string | null;
  published_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface RosterEntry {
  id: string;
  roster_period_id: string;
  employee_id: string;
  roster_date: string;
  day_status: DayStatus;
  total_workload: number;
  is_manual_override: boolean;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface RosterAssignment {
  id: string;
  roster_entry_id: string;
  roster_period_id: string;
  employee_id: string;
  roster_date: string;
  brand_id: string;
  process_id: string;
  shift_window: ShiftWindow;
  workload_units: number;
  is_backup_fill: boolean;
  created_at: string;
}

export type SimulationChangeType =
  | "employee_leave"
  | "employee_unavailable"
  | "weekly_off_change"
  | "new_brand_requirement"
  | "increase_min_staff"
  | "reassign_employee";

export interface SimulationChangeInput {
  change_type: SimulationChangeType;
  employee_id?: string;
  start_date?: string;
  end_date?: string;
  new_weekly_off_date?: string;
  old_weekly_off_date?: string;
  brand_id?: string;
  process_id?: string;
  rule_type?: WorkingRuleType;
  min_daily_staff?: number;
  target_employee_id?: string;
  date?: string;
}

export interface BackupCandidate {
  employee_id: string;
  employee_code: string;
  full_name: string;
  pod_id: string;
  pod_name: string;
  same_pod: boolean;
  proficiency_level: ProficiencyLevel;
  current_workload: number;
  max_daily_workload: number;
  projected_workload: number;
  current_process_count: number;
  max_concurrent_processes: number;
  shift_compatible: boolean;
  score: number;
  rationale: string;
}

export interface SimulationGapRecommendation {
  date: string;
  brand_id: string;
  brand_name: string;
  process_id: string;
  process_code: string;
  process_name: string;
  required_staff: number;
  actual_staff: number;
  shortfall: number;
  reason: string;
  candidates: BackupCandidate[];
  manual_intervention_required: boolean;
}

export interface SimulationResult {
  scenario_id?: string;
  base_roster_period_id: string;
  original_summary: ValidationSummary;
  simulated_summary: ValidationSummary;
  original_entries: RosterEntry[];
  original_assignments: RosterAssignment[];
  simulated_entries: RosterEntry[];
  simulated_assignments: RosterAssignment[];
  delta: {
    coverage_score_diff: number;
    hard_conflicts_diff: number;
    soft_conflicts_diff: number;
    affected_brand_ids: string[];
    affected_process_ids: string[];
    affected_dates: string[];
  };
  recommendations: SimulationGapRecommendation[];
  applied_replacements: Array<{
    date: string;
    brand_id: string;
    process_id: string;
    employee_id: string;
  }>;
  can_apply_cleanly: boolean;
}

export interface SimulationScenario {
  id: string;
  base_roster_period_id: string;
  name: string;
  description: string;
  status: "draft" | "applied" | "discarded";
  impact_summary: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface SimulationChange {
  id: string;
  scenario_id: string;
  change_type: SimulationChangeType;
  payload: SimulationChangeInput;
  created_at: string;
}

export interface AuditLog {
  id: string;
  entity_type: string;
  entity_id: string;
  action: string;
  actor: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface WorkspaceDataset {
  pods: Pod[];
  employees: Employee[];
  processes: OperationalProcess[];
  employee_skills: EmployeeSkill[];
  holiday_calendars: HolidayCalendar[];
  public_holidays: PublicHoliday[];
  brands: Brand[];
  brand_processes: BrandProcess[];
  working_rules: WorkingRule[];
  employee_assignments: EmployeeAssignment[];
  employee_availability: EmployeeAvailability[];
  leave_requests: LeaveRequest[];
  roster_periods: RosterPeriod[];
  roster_entries: RosterEntry[];
  roster_assignments: RosterAssignment[];
  simulation_scenarios: SimulationScenario[];
  simulation_changes: SimulationChange[];
  audit_logs: AuditLog[];
}
