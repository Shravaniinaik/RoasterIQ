import type { WorkspaceDataset } from "@/lib/types";
import { computeBrandProcessCoverageGrid, validateRosterPeriod } from "./validator";

export interface AnalyticsFilters {
  year?: number;
  month?: number;
  pod_id?: string;
  brand_id?: string;
}

export function pickPeriodForMonth(
  dataset: WorkspaceDataset,
  year: number,
  month: number
) {
  const matching = dataset.roster_periods
    .filter((p) => p.year === year && p.month === month)
    .sort((a, b) => {
      // Prefer published, else highest version
      if (a.status === "published" && b.status !== "published") return -1;
      if (b.status === "published" && a.status !== "published") return 1;
      return b.version - a.version;
    });
  return matching[0] ?? dataset.roster_periods[0] ?? null;
}

export function computeDashboardAndReports(
  dataset: WorkspaceDataset,
  filters: AnalyticsFilters = {}
) {
  const targetYear = filters.year ?? 2026;
  const targetMonth = filters.month ?? 12;
  const period = pickPeriodForMonth(dataset, targetYear, targetMonth);

  const activeEmployees = dataset.employees.filter(
    (e) =>
      e.employment_status === "active" &&
      (!filters.pod_id || e.pod_id === filters.pod_id)
  );
  const activeBrands = dataset.brands.filter(
    (b) =>
      b.is_active &&
      (!filters.pod_id || b.pod_id === filters.pod_id) &&
      (!filters.brand_id || b.id === filters.brand_id)
  );
  const activePods = dataset.pods.filter((p) => p.is_active);
  const activeProcesses = dataset.processes.filter((p) => p.is_active);

  const periodEntries = period
    ? dataset.roster_entries.filter((e) => e.roster_period_id === period.id)
    : [];
  const periodAssignments = period
    ? dataset.roster_assignments.filter((a) => a.roster_period_id === period.id)
    : [];

  const filteredBrands = activeBrands;
  const filteredEmployees = filters.brand_id
    ? activeEmployees.filter((emp) =>
        dataset.employee_assignments.some(
          (ea) =>
            ea.is_active &&
            ea.employee_id === emp.id &&
            ea.brand_id === filters.brand_id
        )
      )
    : activeEmployees;

  const validation = period
    ? validateRosterPeriod({
        year: period.year,
        month: period.month,
        employees: filteredEmployees,
        brands: filteredBrands,
        processes: activeProcesses,
        brand_processes: dataset.brand_processes,
        working_rules: dataset.working_rules,
        employee_skills: dataset.employee_skills,
        employee_assignments: dataset.employee_assignments,
        employee_availability: dataset.employee_availability,
        leave_requests: dataset.leave_requests,
        public_holidays: dataset.public_holidays,
        roster_entries: periodEntries,
        roster_assignments: periodAssignments,
      })
    : null;

  const covGrid = period
    ? computeBrandProcessCoverageGrid({
        year: period.year,
        month: period.month,
        employees: filteredEmployees,
        brands: filteredBrands,
        processes: activeProcesses,
        brand_processes: dataset.brand_processes,
        working_rules: dataset.working_rules,
        employee_skills: dataset.employee_skills,
        employee_assignments: dataset.employee_assignments,
        employee_availability: dataset.employee_availability,
        leave_requests: dataset.leave_requests,
        public_holidays: dataset.public_holidays,
        roster_entries: periodEntries,
        roster_assignments: periodAssignments,
      })
    : [];

  // Brand-wise coverage breakdown
  const brandCoverage = filteredBrands.map((brand) => {
    const cells = covGrid.filter((c) => c.brand_id === brand.id && c.is_operating);
    const req = cells.reduce((s, c) => s + c.required_staff, 0);
    const filled = cells.reduce((s, c) => s + Math.min(c.actual_staff, c.required_staff), 0);
    const gaps = cells.reduce((s, c) => s + c.gap, 0);
    const assignedEmps = Array.from(
      new Set(
        dataset.employee_assignments
          .filter((ea) => ea.brand_id === brand.id && ea.is_active)
          .map((ea) => ea.employee_id)
      )
    );
    return {
      brand_id: brand.id,
      brand_name: brand.name,
      brand_code: brand.code,
      pod_id: brand.pod_id,
      required_slots: req,
      filled_slots: filled,
      gap_slots: gaps,
      coverage_pct: req === 0 ? 100 : Number(((filled / req) * 100).toFixed(1)),
      assigned_employee_count: assignedEmps.length,
      is_single_employee: assignedEmps.length === 1,
    };
  });

  // Process coverage summary
  const processCoverage = activeProcesses.map((proc) => {
    const cells = covGrid.filter((c) => c.process_id === proc.id && c.is_operating);
    const req = cells.reduce((s, c) => s + c.required_staff, 0);
    const filled = cells.reduce((s, c) => s + Math.min(c.actual_staff, c.required_staff), 0);
    const gaps = cells.reduce((s, c) => s + c.gap, 0);
    return {
      process_id: proc.id,
      process_code: proc.code,
      process_name: proc.name,
      required_slots: req,
      filled_slots: filled,
      gap_slots: gaps,
      coverage_pct: req === 0 ? 100 : Number(((filled / req) * 100).toFixed(1)),
    };
  });

  // Employee workload & weekly-off fairness
  const employeeMetrics = filteredEmployees.map((emp) => {
    const entries = periodEntries.filter((e) => e.employee_id === emp.id);
    const workingDays = entries.filter((e) => e.day_status === "working").length;
    const weeklyOffDays = entries.filter((e) => e.day_status === "weekly_off").length;
    const leaveDays = entries.filter(
      (e) => e.day_status === "leave" || e.day_status === "comp_off"
    ).length;
    const totalWorkload = entries.reduce((s, e) => s + e.total_workload, 0);
    const maxMonthlyCapacity = Math.max(1, workingDays * emp.max_daily_workload);
    const utilizationPct =
      workingDays === 0
        ? 0
        : Number(((totalWorkload / maxMonthlyCapacity) * 100).toFixed(1));
    const avgDailyWorkload =
      workingDays === 0 ? 0 : Number((totalWorkload / workingDays).toFixed(1));

    return {
      employee_id: emp.id,
      employee_code: emp.employee_code,
      full_name: emp.full_name,
      pod_id: emp.pod_id,
      role: emp.role,
      working_days: workingDays,
      weekly_off_days: weeklyOffDays,
      leave_days: leaveDays,
      avg_daily_workload: avgDailyWorkload,
      max_daily_workload: emp.max_daily_workload,
      utilization_pct: utilizationPct,
    };
  });

  // Weekly-off fairness distribution
  const offCounts = employeeMetrics.map((m) => m.weekly_off_days);
  const avgWeeklyOffs =
    offCounts.length === 0
      ? 0
      : Number((offCounts.reduce((a, b) => a + b, 0) / offCounts.length).toFixed(2));
  const minWeeklyOffs = offCounts.length === 0 ? 0 : Math.min(...offCounts);
  const maxWeeklyOffs = offCounts.length === 0 ? 0 : Math.max(...offCounts);

  const pendingLeaves = dataset.leave_requests.filter(
    (l) =>
      l.status === "pending" &&
      filteredEmployees.some((e) => e.id === l.employee_id)
  );

  const upcomingAbsences = dataset.leave_requests
    .filter(
      (l) =>
        (l.status === "approved" || l.status === "pending") &&
        filteredEmployees.some((e) => e.id === l.employee_id)
    )
    .sort((a, b) => a.start_date.localeCompare(b.start_date))
    .slice(0, 12);

  // Roster completion (% of active employees x month days with roster entries)
  const expectedEntryCount = period
    ? activeEmployees.length * (validation?.daily_summary.length ?? 30)
    : 0;
  const actualEntryCount = periodEntries.filter((e) =>
    activeEmployees.some((emp) => emp.id === e.employee_id)
  ).length;
  const rosterCompletionPct =
    expectedEntryCount === 0
      ? 0
      : Math.min(100, Number(((actualEntryCount / expectedEntryCount) * 100).toFixed(1)));

  return {
    period,
    kpis: {
      total_employees: filteredEmployees.length,
      active_brands: filteredBrands.length,
      operational_pods: activePods.length,
      active_processes: activeProcesses.length,
      roster_completion_pct: rosterCompletionPct,
      overall_coverage_pct: validation?.coverage_score ?? 0,
      pending_leave_requests: pendingLeaves.length,
      critical_coverage_gaps:
        validation?.conflicts.filter((c) => c.severity === "critical").length ?? 0,
    },
    validation,
    coverage_grid: covGrid,
    brand_coverage: brandCoverage,
    process_coverage: processCoverage,
    employee_metrics: employeeMetrics,
    weekly_off_fairness: {
      avg_offs: avgWeeklyOffs,
      min_offs: minWeeklyOffs,
      max_offs: maxWeeklyOffs,
      spread: maxWeeklyOffs - minWeeklyOffs,
    },
    upcoming_absences: upcomingAbsences,
  };
}
