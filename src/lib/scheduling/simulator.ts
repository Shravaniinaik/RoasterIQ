import type {
  BackupCandidate,
  Brand,
  BrandProcess,
  Employee,
  EmployeeAssignment,
  EmployeeAvailability,
  EmployeeSkill,
  LeaveRequest,
  OperationalProcess,
  Pod,
  PublicHoliday,
  RosterAssignment,
  RosterEntry,
  RosterPeriod,
  SimulationChangeInput,
  SimulationGapRecommendation,
  SimulationResult,
  WorkingRule,
} from "@/lib/types";
import { formatLongDate, getMonthDates, safeUUID } from "@/lib/utils";
import { areShiftWindowsCompatible, resolveBrandProcessDayRequirement } from "./calendar";
import { computeBrandProcessCoverageGrid, validateRosterPeriod } from "./validator";

export interface SimulationContext {
  period: RosterPeriod;
  pods: Pod[];
  employees: Employee[];
  brands: Brand[];
  processes: OperationalProcess[];
  brand_processes: BrandProcess[];
  working_rules: WorkingRule[];
  employee_skills: EmployeeSkill[];
  employee_assignments: EmployeeAssignment[];
  employee_availability: EmployeeAvailability[];
  leave_requests: LeaveRequest[];
  public_holidays: PublicHoliday[];
  roster_entries: RosterEntry[];
  roster_assignments: RosterAssignment[];
  changes: SimulationChangeInput[];
  accepted_replacements?: Array<{
    date: string;
    brand_id: string;
    process_id: string;
    employee_id: string;
  }>;
}

export function findRankedBackupCandidates(params: {
  dateStr: string;
  brand: Brand;
  process: OperationalProcess;
  workloadUnits: number;
  shiftWindow: WorkingRule["shift_window"];
  pods: Pod[];
  employees: Employee[];
  employee_skills: EmployeeSkill[];
  employee_assignments: EmployeeAssignment[];
  roster_entries: RosterEntry[];
  roster_assignments: RosterAssignment[];
}): BackupCandidate[] {
  const podMap = new Map(params.pods.map((p) => [p.id, p]));
  const skillLookup = new Map<string, EmployeeSkill["proficiency_level"]>();
  for (const sk of params.employee_skills) {
    if (sk.process_id === params.process.id) {
      skillLookup.set(sk.employee_id, sk.proficiency_level);
    }
  }

  const entryByEmp = new Map<string, RosterEntry>();
  for (const e of params.roster_entries) {
    if (e.roster_date === params.dateStr) {
      entryByEmp.set(e.employee_id, e);
    }
  }

  const assignsByEmp = new Map<string, RosterAssignment[]>();
  for (const ra of params.roster_assignments) {
    if (ra.roster_date === params.dateStr) {
      const arr = assignsByEmp.get(ra.employee_id) ?? [];
      arr.push(ra);
      assignsByEmp.set(ra.employee_id, arr);
    }
  }

  const results: BackupCandidate[] = [];

  for (const emp of params.employees) {
    if (emp.employment_status !== "active") continue;
    const proficiency = skillLookup.get(emp.id);
    if (!proficiency) continue;

    const entry = entryByEmp.get(emp.id);
    // Never recommend an employee on leave, comp_off, or weekly_off
    if (
      !entry ||
      entry.day_status === "leave" ||
      entry.day_status === "comp_off" ||
      entry.day_status === "weekly_off"
    ) {
      continue;
    }

    const dayAssigns = assignsByEmp.get(emp.id) ?? [];
    // Skip if already assigned to this exact brand+process on this date
    if (
      dayAssigns.some(
        (ra) => ra.brand_id === params.brand.id && ra.process_id === params.process.id
      )
    ) {
      continue;
    }

    const curWorkload = dayAssigns.reduce((sum, a) => sum + a.workload_units, 0);
    const projectedWorkload = curWorkload + params.workloadUnits;
    const curProcessCount = dayAssigns.length;

    // Never recommend an over-capacity employee
    if (
      projectedWorkload > emp.max_daily_workload ||
      curProcessCount + 1 > emp.max_concurrent_processes
    ) {
      continue;
    }

    const windows = dayAssigns.map((a) => a.shift_window);
    const shiftCompatible = areShiftWindowsCompatible(windows, params.shiftWindow);
    if (!shiftCompatible) continue;

    const samePod = emp.pod_id === params.brand.pod_id;
    const profScore = proficiency === "primary" ? 40 : proficiency === "backup" ? 28 : 15;
    const podScore = samePod ? 30 : 5;
    const headroomRatio = Math.max(0, (emp.max_daily_workload - projectedWorkload) / emp.max_daily_workload);
    const capacityScore = Math.round(headroomRatio * 25);
    const statusScore = entry.day_status === "working" ? 10 : entry.day_status === "not_required" ? 6 : 2;
    const totalScore = profScore + podScore + capacityScore + statusScore;

    const podName = podMap.get(emp.pod_id)?.name ?? "Unknown Pod";
    const rationaleParts = [
      samePod ? `Same pod (${podName})` : `Cross-pod (${podName})`,
      `${proficiency} ${params.process.code} skill`,
      `${curWorkload}→${projectedWorkload}/${emp.max_daily_workload} workload`,
    ];

    results.push({
      employee_id: emp.id,
      employee_code: emp.employee_code,
      full_name: emp.full_name,
      pod_id: emp.pod_id,
      pod_name: podName,
      same_pod: samePod,
      proficiency_level: proficiency,
      current_workload: curWorkload,
      max_daily_workload: emp.max_daily_workload,
      projected_workload: projectedWorkload,
      current_process_count: curProcessCount,
      max_concurrent_processes: emp.max_concurrent_processes,
      shift_compatible: true,
      score: totalScore,
      rationale: rationaleParts.join(" · "),
    });
  }

  return results.sort((a, b) => b.score - a.score || a.current_workload - b.current_workload);
}

export function runSimulation(ctx: SimulationContext): SimulationResult {
  const monthDates = getMonthDates(ctx.period.year, ctx.period.month);
  const brandMap = new Map(ctx.brands.map((b) => [b.id, b]));
  const processMap = new Map(ctx.processes.map((p) => [p.id, p]));

  // Clone mutable copies for simulation
  const simEntries: RosterEntry[] = ctx.roster_entries.map((e) => ({ ...e }));
  let simAssignments: RosterAssignment[] = ctx.roster_assignments.map((a) => ({ ...a }));
  const simLeaves: LeaveRequest[] = ctx.leave_requests.map((l) => ({ ...l }));
  const simAvail: EmployeeAvailability[] = ctx.employee_availability.map((a) => ({ ...a }));
  const simBrandProcesses: BrandProcess[] = ctx.brand_processes.map((bp) => ({ ...bp }));
  const simRules: WorkingRule[] = ctx.working_rules.map((r) => ({
    ...r,
    operating_days: [...r.operating_days],
    day_specific_min_staff: { ...r.day_specific_min_staff },
  }));
  const simEmployeeAssignments: EmployeeAssignment[] = ctx.employee_assignments.map((ea) => ({
    ...ea,
  }));

  const originalSummary = validateRosterPeriod({
    year: ctx.period.year,
    month: ctx.period.month,
    employees: ctx.employees,
    brands: ctx.brands,
    processes: ctx.processes,
    brand_processes: ctx.brand_processes,
    working_rules: ctx.working_rules,
    employee_skills: ctx.employee_skills,
    employee_assignments: ctx.employee_assignments,
    employee_availability: ctx.employee_availability,
    leave_requests: ctx.leave_requests,
    public_holidays: ctx.public_holidays,
    roster_entries: ctx.roster_entries,
    roster_assignments: ctx.roster_assignments,
  });

  const entryLookup = new Map(
    simEntries.map((e) => [`${e.employee_id}::${e.roster_date}`, e])
  );

  // Apply each simulation change to the cloned state
  for (const ch of ctx.changes) {
    if (ch.change_type === "employee_leave" || ch.change_type === "employee_unavailable") {
      if (!ch.employee_id) continue;
      const start = ch.start_date ?? ch.date ?? monthDates[0];
      const end = ch.end_date ?? start;
      const isLeave = ch.change_type === "employee_leave";

      if (isLeave) {
        simLeaves.push({
          id: safeUUID(),
          employee_id: ch.employee_id,
          leave_type: "planned_leave",
          start_date: start,
          end_date: end,
          status: "approved",
          reason: "Simulated leave",
          reviewed_by: "Simulator",
          reviewed_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
      }

      for (const d of monthDates) {
        if (d < start || d > end) continue;
        if (!isLeave) {
          simAvail.push({
            id: safeUUID(),
            employee_id: ch.employee_id,
            availability_date: d,
            availability_type: "unavailable",
            reason: "Simulated unavailability",
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          });
        }
        const entry = entryLookup.get(`${ch.employee_id}::${d}`);
        if (entry) {
          entry.day_status = "leave";
          entry.total_workload = 0;
          entry.is_manual_override = true;
          entry.notes = isLeave ? "Simulated approved leave" : "Simulated unavailable";
        }
        simAssignments = simAssignments.filter(
          (ra) => !(ra.employee_id === ch.employee_id && ra.roster_date === d)
        );
      }
    } else if (ch.change_type === "weekly_off_change") {
      if (!ch.employee_id) continue;
      if (ch.old_weekly_off_date) {
        const oldEntry = entryLookup.get(`${ch.employee_id}::${ch.old_weekly_off_date}`);
        if (oldEntry && oldEntry.day_status === "weekly_off") {
          oldEntry.day_status = "working";
          oldEntry.is_manual_override = true;
          oldEntry.notes = "Simulated weekly-off moved";
          // Restore default configured assignments for that day if operating
          const empAsgn = simEmployeeAssignments.filter(
            (ea) => ea.employee_id === ch.employee_id && ea.is_active
          );
          for (const ea of empAsgn) {
            const brand = brandMap.get(ea.brand_id);
            const proc = processMap.get(ea.process_id);
            const bp = simBrandProcesses.find(
              (b) => b.brand_id === ea.brand_id && b.process_id === ea.process_id
            );
            if (!brand || !proc || !bp) continue;
            const req = resolveBrandProcessDayRequirement(
              brand,
              bp,
              proc,
              simRules,
              ctx.public_holidays,
              ch.old_weekly_off_date
            );
            if (req.is_operating) {
              const units = ea.allocation_percent ?? req.workload_units;
              simAssignments.push({
                id: safeUUID(),
                roster_entry_id: oldEntry.id,
                roster_period_id: ctx.period.id,
                employee_id: ch.employee_id,
                roster_date: ch.old_weekly_off_date,
                brand_id: ea.brand_id,
                process_id: ea.process_id,
                shift_window: ea.shift_window,
                workload_units: units,
                is_backup_fill: false,
                created_at: new Date().toISOString(),
              });
              oldEntry.total_workload += units;
            }
          }
        }
      }
      if (ch.new_weekly_off_date) {
        const newEntry = entryLookup.get(`${ch.employee_id}::${ch.new_weekly_off_date}`);
        if (newEntry) {
          newEntry.day_status = "weekly_off";
          newEntry.total_workload = 0;
          newEntry.is_manual_override = true;
          newEntry.notes = "Simulated weekly-off change";
          simAssignments = simAssignments.filter(
            (ra) =>
              !(
                ra.employee_id === ch.employee_id &&
                ra.roster_date === ch.new_weekly_off_date
              )
          );
        }
      }
    } else if (
      ch.change_type === "new_brand_requirement" ||
      ch.change_type === "increase_min_staff"
    ) {
      if (!ch.brand_id || !ch.process_id) continue;
      const newMin = ch.min_daily_staff ?? 2;
      let bp = simBrandProcesses.find(
        (b) => b.brand_id === ch.brand_id && b.process_id === ch.process_id
      );
      if (!bp) {
        bp = {
          id: safeUUID(),
          brand_id: ch.brand_id,
          process_id: ch.process_id,
          is_active: true,
          min_daily_staff: newMin,
          workload_weight: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        simBrandProcesses.push(bp);
      } else {
        bp.is_active = true;
        bp.min_daily_staff = newMin;
      }

      let rule = simRules.find(
        (r) => r.brand_id === ch.brand_id && r.process_id === ch.process_id
      );
      if (!rule) {
        const brandDefault = simRules.find(
          (r) => r.brand_id === ch.brand_id && r.process_id === null
        );
        const ruleType = ch.rule_type ?? brandDefault?.rule_type ?? "365_days";
        const opDays =
          ruleType === "sundays_and_holidays_off"
            ? [1, 2, 3, 4, 5, 6]
            : ruleType === "mon_to_fri"
              ? [1, 2, 3, 4, 5]
              : [0, 1, 2, 3, 4, 5, 6];
        rule = {
          id: safeUUID(),
          brand_id: ch.brand_id,
          process_id: ch.process_id,
          rule_type: ruleType,
          operating_days: opDays,
          observe_public_holidays: ruleType !== "365_days",
          min_staff_weekday: newMin,
          min_staff_saturday: newMin,
          min_staff_sunday: opDays.includes(0) ? newMin : 0,
          day_specific_min_staff: ch.date ? { [ch.date]: newMin } : {},
          shift_window: "full_day",
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        simRules.push(rule);
      } else {
        if (ch.date) {
          rule.day_specific_min_staff[ch.date] = newMin;
        } else {
          rule.min_staff_weekday = newMin;
          rule.min_staff_saturday = newMin;
          if (rule.operating_days.includes(0)) rule.min_staff_sunday = newMin;
        }
      }
    } else if (ch.change_type === "reassign_employee") {
      if (!ch.employee_id || !ch.brand_id || !ch.process_id) continue;
      const targetDates = ch.date
        ? [ch.date]
        : ch.start_date && ch.end_date
          ? monthDates.filter((d) => d >= ch.start_date! && d <= ch.end_date!)
          : monthDates;
      for (const d of targetDates) {
        // Remove source employee from brand+process on d
        simAssignments = simAssignments.filter(
          (ra) =>
            !(
              ra.employee_id === ch.employee_id &&
              ra.roster_date === d &&
              ra.brand_id === ch.brand_id &&
              ra.process_id === ch.process_id
            )
        );
        // Add target employee if provided
        if (ch.target_employee_id) {
          const targetEntry = entryLookup.get(`${ch.target_employee_id}::${d}`);
          const brand = brandMap.get(ch.brand_id);
          const proc = processMap.get(ch.process_id);
          const bp = simBrandProcesses.find(
            (b) => b.brand_id === ch.brand_id && b.process_id === ch.process_id
          );
          if (targetEntry && brand && proc && bp) {
            const req = resolveBrandProcessDayRequirement(
              brand,
              bp,
              proc,
              simRules,
              ctx.public_holidays,
              d
            );
            if (req.is_operating && targetEntry.day_status === "working") {
              simAssignments.push({
                id: safeUUID(),
                roster_entry_id: targetEntry.id,
                roster_period_id: ctx.period.id,
                employee_id: ch.target_employee_id,
                roster_date: d,
                brand_id: ch.brand_id,
                process_id: ch.process_id,
                shift_window: req.shift_window,
                workload_units: req.workload_units,
                is_backup_fill: true,
                created_at: new Date().toISOString(),
              });
              targetEntry.total_workload += req.workload_units;
            }
          }
        }
      }
    }
  }

  // Apply any manager-accepted backup replacements inside the simulation
  const appliedReplacements: SimulationResult["applied_replacements"] = [];
  for (const rep of ctx.accepted_replacements ?? []) {
    const entry = entryLookup.get(`${rep.employee_id}::${rep.date}`);
    const brand = brandMap.get(rep.brand_id);
    const proc = processMap.get(rep.process_id);
    const bp = simBrandProcesses.find(
      (b) => b.brand_id === rep.brand_id && b.process_id === rep.process_id
    );
    if (!entry || !brand || !proc || !bp) continue;
    const req = resolveBrandProcessDayRequirement(
      brand,
      bp,
      proc,
      simRules,
      ctx.public_holidays,
      rep.date
    );
    const already = simAssignments.some(
      (ra) =>
        ra.employee_id === rep.employee_id &&
        ra.roster_date === rep.date &&
        ra.brand_id === rep.brand_id &&
        ra.process_id === rep.process_id
    );
    if (!already && entry.day_status !== "leave" && entry.day_status !== "comp_off" && entry.day_status !== "weekly_off") {
      if (entry.day_status !== "working") {
        entry.day_status = "working";
        entry.notes = `Simulated backup for ${brand.name}`;
      }
      entry.is_manual_override = true;
      entry.total_workload += req.workload_units;
      simAssignments.push({
        id: safeUUID(),
        roster_entry_id: entry.id,
        roster_period_id: ctx.period.id,
        employee_id: rep.employee_id,
        roster_date: rep.date,
        brand_id: rep.brand_id,
        process_id: rep.process_id,
        shift_window: req.shift_window,
        workload_units: req.workload_units,
        is_backup_fill: true,
        created_at: new Date().toISOString(),
      });
      appliedReplacements.push(rep);
    }
  }

  const simContext = {
    year: ctx.period.year,
    month: ctx.period.month,
    employees: ctx.employees,
    brands: ctx.brands,
    processes: ctx.processes,
    brand_processes: simBrandProcesses,
    working_rules: simRules,
    employee_skills: ctx.employee_skills,
    employee_assignments: simEmployeeAssignments,
    employee_availability: simAvail,
    leave_requests: simLeaves,
    public_holidays: ctx.public_holidays,
    roster_entries: simEntries,
    roster_assignments: simAssignments,
  };

  const simulatedSummary = validateRosterPeriod(simContext);
  const covGrid = computeBrandProcessCoverageGrid(simContext);

  // Build ranked backup recommendations for every remaining gap in the simulated state
  const recommendations: SimulationGapRecommendation[] = [];
  const affectedBrands = new Set<string>();
  const affectedProcesses = new Set<string>();
  const affectedDates = new Set<string>();

  for (const cell of covGrid) {
    if (cell.gap <= 0) continue;
    const brand = brandMap.get(cell.brand_id);
    const proc = processMap.get(cell.process_id);
    const bp = simBrandProcesses.find(
      (b) => b.brand_id === cell.brand_id && b.process_id === cell.process_id
    );
    if (!brand || !proc || !bp) continue;

    affectedBrands.add(brand.id);
    affectedProcesses.add(proc.id);
    affectedDates.add(cell.date);

    const req = resolveBrandProcessDayRequirement(
      brand,
      bp,
      proc,
      simRules,
      ctx.public_holidays,
      cell.date
    );

    const candidates = findRankedBackupCandidates({
      dateStr: cell.date,
      brand,
      process: proc,
      workloadUnits: req.workload_units,
      shiftWindow: req.shift_window,
      pods: ctx.pods,
      employees: ctx.employees,
      employee_skills: ctx.employee_skills,
      employee_assignments: simEmployeeAssignments,
      roster_entries: simEntries,
      roster_assignments: simAssignments,
    });

    recommendations.push({
      date: cell.date,
      brand_id: brand.id,
      brand_name: brand.name,
      process_id: proc.id,
      process_code: proc.code,
      process_name: proc.name,
      required_staff: cell.required_staff,
      actual_staff: cell.actual_staff,
      shortfall: cell.gap,
      reason: `${brand.name} requires ${proc.name} coverage on ${formatLongDate(cell.date)} (short by ${cell.gap}).`,
      candidates: candidates.slice(0, 5),
      manual_intervention_required: candidates.length < cell.gap,
    });
  }

  for (const c of simulatedSummary.conflicts) {
    if (c.brand_id) affectedBrands.add(c.brand_id);
    if (c.process_id) affectedProcesses.add(c.process_id);
    if (c.date) affectedDates.add(c.date);
  }

  return {
    base_roster_period_id: ctx.period.id,
    original_summary: originalSummary,
    simulated_summary: simulatedSummary,
    original_entries: ctx.roster_entries,
    original_assignments: ctx.roster_assignments,
    simulated_entries: simEntries,
    simulated_assignments: simAssignments,
    delta: {
      coverage_score_diff: Number(
        (simulatedSummary.coverage_score - originalSummary.coverage_score).toFixed(2)
      ),
      hard_conflicts_diff:
        simulatedSummary.hard_conflict_count - originalSummary.hard_conflict_count,
      soft_conflicts_diff:
        simulatedSummary.soft_conflict_count - originalSummary.soft_conflict_count,
      affected_brand_ids: Array.from(affectedBrands),
      affected_process_ids: Array.from(affectedProcesses),
      affected_dates: Array.from(affectedDates).sort(),
    },
    recommendations,
    applied_replacements: appliedReplacements,
    can_apply_cleanly: simulatedSummary.is_valid,
  };
}
