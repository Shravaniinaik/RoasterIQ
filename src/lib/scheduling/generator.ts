import type {
  Brand,
  BrandProcess,
  DayStatus,
  Employee,
  EmployeeAssignment,
  EmployeeAvailability,
  EmployeeSkill,
  LeaveRequest,
  OperationalProcess,
  PublicHoliday,
  RosterAssignment,
  RosterEntry,
  RosterPeriod,
  ValidationSummary,
  WorkingRule,
} from "@/lib/types";
import {
  formatMonthYear,
  getCalendarWeekKey,
  getDayOfWeek,
  getMonthDates,
  safeUUID,
} from "@/lib/utils";
import {
  areShiftWindowsCompatible,
  getApprovedLeaveForDate,
  getAvailabilityOverrideForDate,
  resolveBrandProcessDayRequirement,
} from "./calendar";
import { validateRosterPeriod } from "./validator";

export interface GenerateRosterInput {
  year: number;
  month: number;
  version?: number;
  name?: string;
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
}

export interface GeneratedRosterOutput {
  period: RosterPeriod;
  entries: RosterEntry[];
  assignments: RosterAssignment[];
  validation: ValidationSummary;
}

export function generateMonthlyRoster(input: GenerateRosterInput): GeneratedRosterOutput {
  const nowISO = new Date().toISOString();
  const periodId = safeUUID();
  const version = input.version ?? 1;
  const dates = getMonthDates(input.year, input.month);

  const activeEmployees = input.employees
    .filter((e) => e.employment_status === "active")
    .sort((a, b) => a.employee_code.localeCompare(b.employee_code));

  const brandMap = new Map(input.brands.map((b) => [b.id, b]));
  const processMap = new Map(input.processes.map((p) => [p.id, p]));
  const bpMap = new Map(
    input.brand_processes
      .filter((bp) => bp.is_active)
      .map((bp) => [`${bp.brand_id}::${bp.process_id}`, bp])
  );

  const skillMap = new Map<string, Map<string, EmployeeSkill["proficiency_level"]>>();
  for (const sk of input.employee_skills) {
    const m = skillMap.get(sk.employee_id) ?? new Map();
    m.set(sk.process_id, sk.proficiency_level);
    skillMap.set(sk.employee_id, m);
  }

  const activeAssignments = input.employee_assignments.filter((ea) => ea.is_active);
  const assignmentsByEmp = new Map<string, EmployeeAssignment[]>();
  const assignmentsByBP = new Map<string, EmployeeAssignment[]>();
  for (const ea of activeAssignments) {
    const brand = brandMap.get(ea.brand_id);
    const proc = processMap.get(ea.process_id);
    const bp = bpMap.get(`${ea.brand_id}::${ea.process_id}`);
    if (!brand?.is_active || !proc?.is_active || !bp) continue;

    const eList = assignmentsByEmp.get(ea.employee_id) ?? [];
    eList.push(ea);
    assignmentsByEmp.set(ea.employee_id, eList);

    const bpKey = `${ea.brand_id}::${ea.process_id}`;
    const bList = assignmentsByBP.get(bpKey) ?? [];
    bList.push(ea);
    assignmentsByBP.set(bpKey, bList);
  }

  // Precompute daily requirements for all active brand_processes
  interface DayBPReq {
    brand: Brand;
    bp: BrandProcess;
    process: OperationalProcess;
    is_operating: boolean;
    is_holiday: boolean;
    holiday_name: string | null;
    required_staff: number;
    workload_units: number;
    shift_window: WorkingRule["shift_window"];
  }
  const reqByDateBP = new Map<string, DayBPReq>();
  const operatingReqsByDate = new Map<string, DayBPReq[]>();

  for (const dateStr of dates) {
    const opList: DayBPReq[] = [];
    for (const bp of input.brand_processes) {
      if (!bp.is_active) continue;
      const brand = brandMap.get(bp.brand_id);
      const proc = processMap.get(bp.process_id);
      if (!brand?.is_active || !proc?.is_active) continue;
      const resolved = resolveBrandProcessDayRequirement(
        brand,
        bp,
        proc,
        input.working_rules,
        input.public_holidays,
        dateStr
      );
      const item: DayBPReq = {
        brand,
        bp,
        process: proc,
        ...resolved,
      };
      reqByDateBP.set(`${dateStr}::${brand.id}::${proc.id}`, item);
      if (resolved.is_operating && resolved.required_staff > 0) {
        opList.push(item);
      }
    }
    operatingReqsByDate.set(dateStr, opList);
  }

  // Track hard unavailability per employee::date
  const hardStatusMap = new Map<string, "leave" | "comp_off" | "weekly_off_override">();
  for (const emp of activeEmployees) {
    for (const dateStr of dates) {
      const leave = getApprovedLeaveForDate(emp.id, dateStr, input.leave_requests);
      if (leave) {
        hardStatusMap.set(
          `${emp.id}::${dateStr}`,
          leave.leave_type === "comp_off" ? "comp_off" : "leave"
        );
        continue;
      }
      const ov = getAvailabilityOverrideForDate(
        emp.id,
        dateStr,
        input.employee_availability
      );
      if (ov?.availability_type === "comp_off") {
        hardStatusMap.set(`${emp.id}::${dateStr}`, "comp_off");
      } else if (ov?.availability_type === "unavailable") {
        hardStatusMap.set(`${emp.id}::${dateStr}`, "leave");
      } else if (ov?.availability_type === "weekly_off_override") {
        hardStatusMap.set(`${emp.id}::${dateStr}`, "weekly_off_override");
      }
    }
  }

  // Helper: check if an employee has backup coverage capability for a brand+process on a date
  const findEligibleBackupsCount = (
    dateStr: string,
    brand: Brand,
    processId: string,
    workloadUnits: number,
    shiftWindow: WorkingRule["shift_window"],
    excludeEmpIds: Set<string>,
    plannedWeeklyOffs: Map<string, Set<string>>
  ): number => {
    let count = 0;
    for (const candidate of activeEmployees) {
      if (excludeEmpIds.has(candidate.id)) continue;
      if (hardStatusMap.has(`${candidate.id}::${dateStr}`)) continue;
      if (plannedWeeklyOffs.get(candidate.id)?.has(dateStr)) continue;
      const skills = skillMap.get(candidate.id);
      if (!skills?.has(processId)) continue;
      // Estimate candidate's own operating workload on dateStr
      const candAssigns = assignmentsByEmp.get(candidate.id) ?? [];
      let estWorkload = 0;
      let estCount = 0;
      const windows: WorkingRule["shift_window"][] = [];
      for (const ca of candAssigns) {
        const r = reqByDateBP.get(`${dateStr}::${ca.brand_id}::${ca.process_id}`);
        if (r?.is_operating) {
          estWorkload += ca.allocation_percent ?? r.workload_units;
          estCount++;
          windows.push(ca.shift_window);
        }
      }
      if (
        estWorkload + workloadUnits <= candidate.max_daily_workload &&
        estCount + 1 <= candidate.max_concurrent_processes &&
        areShiftWindowsCompatible(windows, shiftWindow) &&
        candidate.pod_id === brand.pod_id
      ) {
        count++;
      }
    }
    return count;
  };

  // Phase 1: Weekly-off planning by calendar week using constraint propagation + backtracking
  const weeksMap = new Map<string, string[]>();
  for (const dateStr of dates) {
    const wk = getCalendarWeekKey(dateStr);
    const list = weeksMap.get(wk) ?? [];
    list.push(dateStr);
    weeksMap.set(wk, list);
  }

  const plannedWeeklyOffs = new Map<string, Set<string>>();
  for (const emp of activeEmployees) {
    plannedWeeklyOffs.set(emp.id, new Set<string>());
  }

  // Record explicit weekly_off_override first
  for (const emp of activeEmployees) {
    for (const dateStr of dates) {
      if (hardStatusMap.get(`${emp.id}::${dateStr}`) === "weekly_off_override") {
        plannedWeeklyOffs.get(emp.id)!.add(dateStr);
      }
    }
  }

  const weekEntries = Array.from(weeksMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));

  for (const [, weekDates] of weekEntries) {
    // Only assign weekly off in weeks with at least 4 days in the month (or if employee prefers a day inside partial week)
    const isFullOrMajorWeek = weekDates.length >= 4;

    // Group employees into connected components by shared brand_id so multi-employee brand weekly offs stagger cleanly
    const assignedWeekEmps = activeEmployees.filter((emp) => {
      // Skip if already has weekly_off_override or approved leave/comp_off in this week
      const alreadyOff = weekDates.some((d) => {
        const hs = hardStatusMap.get(`${emp.id}::${d}`);
        return hs === "weekly_off_override" || hs === "leave" || hs === "comp_off";
      });
      if (alreadyOff) return false;
      if (!isFullOrMajorWeek) {
        // In partial boundary weeks (<4 days), only give weekly off if employee's preferred off day falls in this week AND all their brands are non-operating that day
        if (emp.preferred_weekly_off_day === null) return false;
        return weekDates.some((d) => {
          if (getDayOfWeek(d) !== emp.preferred_weekly_off_day) return false;
          const empAsgn = assignmentsByEmp.get(emp.id) ?? [];
          return (
            empAsgn.length === 0 ||
            empAsgn.every((ea) => !reqByDateBP.get(`${d}::${ea.brand_id}::${ea.process_id}`)?.is_operating)
          );
        });
      }
      return true;
    });

    // Helper: check if giving `emp` weekly off on `dateStr` leaves all their brand+processes coverable
    const evaluateOffDay = (
      emp: Employee,
      dateStr: string,
      currentWeekOffs: Map<string, string>
    ): { feasible: boolean; needsBackup: boolean; allNonOperating: boolean; score: number } => {
      if (hardStatusMap.has(`${emp.id}::${dateStr}`)) {
        return { feasible: false, needsBackup: false, allNonOperating: false, score: -9999 };
      }
      const empAssigns = assignmentsByEmp.get(emp.id) ?? [];
      let allNonOp = true;
      let needsBackup = false;
      let unrecoverable = false;

      for (const ea of empAssigns) {
        const req = reqByDateBP.get(`${dateStr}::${ea.brand_id}::${ea.process_id}`);
        if (!req || !req.is_operating || req.required_staff === 0) continue;
        allNonOp = false;

        // Count other assigned employees for this brand+process who are NOT off on dateStr
        const coAssigned = assignmentsByBP.get(`${ea.brand_id}::${ea.process_id}`) ?? [];
        let remainingAvailable = 0;
        const excludeSet = new Set<string>([emp.id]);
        for (const other of coAssigned) {
          excludeSet.add(other.employee_id);
          if (other.employee_id === emp.id) continue;
          if (hardStatusMap.has(`${other.employee_id}::${dateStr}`)) continue;
          if (plannedWeeklyOffs.get(other.employee_id)?.has(dateStr)) continue;
          if (currentWeekOffs.get(other.employee_id) === dateStr) continue;
          remainingAvailable++;
        }

        if (remainingAvailable < req.required_staff) {
          // Can an eligible pod backup cover?
          const backups = findEligibleBackupsCount(
            dateStr,
            req.brand,
            req.process.id,
            req.workload_units,
            req.shift_window,
            excludeSet,
            plannedWeeklyOffs
          );
          if (backups >= req.required_staff - remainingAvailable) {
            needsBackup = true;
          } else {
            unrecoverable = true;
          }
        }
      }

      if (unrecoverable) {
        return { feasible: false, needsBackup: false, allNonOperating: false, score: -1000 };
      }

      let score = 0;
      if (allNonOp) score += 500;
      if (!needsBackup) score += 200;
      if (emp.preferred_weekly_off_day === getDayOfWeek(dateStr)) score += 60;
      // Fairness: check spacing from last weekly off
      const prevOffs = Array.from(plannedWeeklyOffs.get(emp.id) ?? []).sort();
      const lastOff = prevOffs[prevOffs.length - 1];
      if (lastOff) {
        const dayDiff = Math.abs(
          (new Date(`${dateStr}T00:00:00Z`).getTime() -
            new Date(`${lastOff}T00:00:00Z`).getTime()) /
            86400000
        );
        if (dayDiff >= 5 && dayDiff <= 9) score += 30;
        else if (dayDiff <= 2) score -= 120;
      }
      // Prefer Sunday lightly as default tie-breaker if no preference set
      if (emp.preferred_weekly_off_day === null && getDayOfWeek(dateStr) === 0) {
        score += 10;
      }

      return { feasible: true, needsBackup, allNonOperating: allNonOp, score };
    };

    // Group employees by primary pod / shared brand cluster for bounded backtracking
    const byPod = new Map<string, Employee[]>();
    for (const emp of assignedWeekEmps) {
      const list = byPod.get(emp.pod_id) ?? [];
      list.push(emp);
      byPod.set(emp.pod_id, list);
    }

    for (const [, podEmps] of byPod.entries()) {
      // Order most constrained employees first (more brand assignments / shared brands)
      const ordered = [...podEmps].sort((a, b) => {
        const ca = assignmentsByEmp.get(a.id)?.length ?? 0;
        const cb = assignmentsByEmp.get(b.id)?.length ?? 0;
        return cb - ca;
      });

      const bestChoice = new Map<string, string>();
      let bestTotalScore = -Infinity;

      const currentAssignment = new Map<string, string>();

      const backtrack = (idx: number, accScore: number) => {
        if (idx >= ordered.length) {
          if (accScore > bestTotalScore) {
            bestTotalScore = accScore;
            bestChoice.clear();
            for (const [k, v] of currentAssignment.entries()) {
              bestChoice.set(k, v);
            }
          }
          return;
        }

        const emp = ordered[idx];
        const evaluated = weekDates
          .map((d) => ({ dateStr: d, eval: evaluateOffDay(emp, d, currentAssignment) }))
          .filter((x) => x.eval.feasible)
          .sort((a, b) => b.eval.score - a.eval.score);

        // Try top 3 feasible off days (bounded branching factor for deterministic fast solve)
        const candidates = evaluated.slice(0, 3);
        if (candidates.length === 0) {
          // Mandatory client coverage takes priority over weekly off if no backup exists!
          backtrack(idx + 1, accScore - 50);
          return;
        }

        for (const cand of candidates) {
          currentAssignment.set(emp.id, cand.dateStr);
          backtrack(idx + 1, accScore + cand.eval.score);
          currentAssignment.delete(emp.id);
        }
      };

      backtrack(0, 0);

      for (const [empId, offDate] of bestChoice.entries()) {
        plannedWeeklyOffs.get(empId)!.add(offDate);
      }
    }
  }

  // Phase 2: Build daily entries and allocate brand+process assignments + backup fills
  const entries: RosterEntry[] = [];
  const assignments: RosterAssignment[] = [];

  const entryByEmpDate = new Map<string, RosterEntry>();
  const empDayWorkload = new Map<string, number>();
  const empDayProcessCount = new Map<string, number>();
  const empDayWindows = new Map<string, ShiftWindowList>();
  const empDayAssignedBPs = new Map<string, Set<string>>();

  type ShiftWindowList = Array<WorkingRule["shift_window"]>;

  // Initialize entries for each employee x date
  for (const dateStr of dates) {
    for (const emp of activeEmployees) {
      const key = `${emp.id}::${dateStr}`;
      const hs = hardStatusMap.get(key);
      const isPlannedOff = plannedWeeklyOffs.get(emp.id)?.has(dateStr) ?? false;
      const empAssigns = assignmentsByEmp.get(emp.id) ?? [];

      let dayStatus: DayStatus = "working";
      let notes = "";

      if (hs === "leave") {
        dayStatus = "leave";
        notes = "Approved leave";
      } else if (hs === "comp_off") {
        dayStatus = "comp_off";
        notes = "Approved comp-off";
      } else if (hs === "weekly_off_override" || isPlannedOff) {
        dayStatus = "weekly_off";
        notes = hs === "weekly_off_override" ? "Manager weekly-off override" : "Scheduled weekly off";
      } else if (empAssigns.length > 0) {
        // Check if ALL assigned brand+processes are closed on this day
        const anyOperating = empAssigns.some(
          (ea) => reqByDateBP.get(`${dateStr}::${ea.brand_id}::${ea.process_id}`)?.is_operating
        );
        if (!anyOperating) {
          const anyHoliday = empAssigns.some(
            (ea) => reqByDateBP.get(`${dateStr}::${ea.brand_id}::${ea.process_id}`)?.is_holiday
          );
          dayStatus = anyHoliday ? "holiday" : "not_required";
          notes = anyHoliday ? "Assigned brand holiday" : "Non-operating day for assigned brands";
        }
      }

      const entry: RosterEntry = {
        id: safeUUID(),
        roster_period_id: periodId,
        employee_id: emp.id,
        roster_date: dateStr,
        day_status: dayStatus,
        total_workload: 0,
        is_manual_override: false,
        notes,
        created_at: nowISO,
        updated_at: nowISO,
      };
      entries.push(entry);
      entryByEmpDate.set(key, entry);
      empDayWorkload.set(key, 0);
      empDayProcessCount.set(key, 0);
      empDayWindows.set(key, []);
      empDayAssignedBPs.set(key, new Set());
    }
  }

  // Monthly workload tracking for balanced backup distribution
  const empMonthlyWorkload = new Map<string, number>(activeEmployees.map((e) => [e.id, 0]));

  const tryAssignEmployeeToBP = (
    emp: Employee,
    req: DayBPReq,
    dateStr: string,
    shiftWindow: WorkingRule["shift_window"],
    workloadUnits: number,
    isBackup: boolean
  ): boolean => {
    const key = `${emp.id}::${dateStr}`;
    const entry = entryByEmpDate.get(key);
    if (!entry) return false;

    // Hard check: cannot work on leave, comp_off, or weekly_off
    if (entry.day_status === "leave" || entry.day_status === "comp_off" || entry.day_status === "weekly_off") {
      return false;
    }

    // Hard check: must hold skill qualification
    if (!skillMap.get(emp.id)?.has(req.process.id)) {
      return false;
    }

    const bpKey = `${req.brand.id}::${req.process.id}`;
    const alreadySet = empDayAssignedBPs.get(key)!;
    if (alreadySet.has(bpKey)) return false;

    const curWorkload = empDayWorkload.get(key) ?? 0;
    const curCount = empDayProcessCount.get(key) ?? 0;
    const curWindows = empDayWindows.get(key) ?? [];

    if (curWorkload + workloadUnits > emp.max_daily_workload) return false;
    if (curCount + 1 > emp.max_concurrent_processes) return false;
    if (!areShiftWindowsCompatible(curWindows, shiftWindow)) return false;

    // If employee was 'not_required' or 'holiday' ONLY because their own brand was closed,
    // only pull them as backup if it's NOT a holiday_work restriction (prefer 'working' standby employees first)
    if (entry.day_status !== "working") {
      entry.day_status = "working";
      entry.notes = isBackup ? `Backup coverage for ${req.brand.name}` : "";
    }

    const ra: RosterAssignment = {
      id: safeUUID(),
      roster_entry_id: entry.id,
      roster_period_id: periodId,
      employee_id: emp.id,
      roster_date: dateStr,
      brand_id: req.brand.id,
      process_id: req.process.id,
      shift_window: shiftWindow,
      workload_units: workloadUnits,
      is_backup_fill: isBackup,
      created_at: nowISO,
    };
    assignments.push(ra);
    alreadySet.add(bpKey);
    empDayWorkload.set(key, curWorkload + workloadUnits);
    empDayProcessCount.set(key, curCount + 1);
    curWindows.push(shiftWindow);
    entry.total_workload = curWorkload + workloadUnits;
    empMonthlyWorkload.set(emp.id, (empMonthlyWorkload.get(emp.id) ?? 0) + workloadUnits);

    return true;
  };

  // Assign primary/dedicated/shared employees first, then backups
  for (const dateStr of dates) {
    const reqs = [...(operatingReqsByDate.get(dateStr) ?? [])].sort((a, b) => {
      // Single-employee / tighter requirements first
      const ca = assignmentsByBP.get(`${a.brand.id}::${a.process.id}`)?.length ?? 0;
      const cb = assignmentsByBP.get(`${b.brand.id}::${b.process.id}`)?.length ?? 0;
      return ca - cb;
    });

    const unfilled: Array<{ req: DayBPReq; needed: number }> = [];

    // Pass 1: Configured assigned employees
    for (const req of reqs) {
      const configured = [...(assignmentsByBP.get(`${req.brand.id}::${req.process.id}`) ?? [])].sort(
        (a, b) => {
          const rank = { dedicated: 0, primary: 1, shared: 2, backup: 3 };
          return rank[a.assignment_role] - rank[b.assignment_role];
        }
      );

      let filled = 0;
      for (const ea of configured) {
        if (filled >= req.required_staff) break;
        const emp = activeEmployees.find((e) => e.id === ea.employee_id);
        if (!emp) continue;
        const units = ea.allocation_percent ?? req.workload_units;
        const sw = ea.shift_window ?? req.shift_window;
        if (tryAssignEmployeeToBP(emp, req, dateStr, sw, units, ea.assignment_role === "backup")) {
          filled++;
        }
      }

      if (filled < req.required_staff) {
        unfilled.push({ req, needed: req.required_staff - filled });
      }
    }

    // Pass 2: Eligible backup pool for any remaining unfilled slots
    for (const item of unfilled) {
      let remaining = item.needed;
      // Rank candidates: working status > not_required > holiday; same pod > other pod; primary skill > backup > trainee; lowest monthly workload
      const candidates = activeEmployees
        .filter((emp) => {
          const entry = entryByEmpDate.get(`${emp.id}::${dateStr}`);
          if (!entry) return false;
          if (
            entry.day_status === "leave" ||
            entry.day_status === "comp_off" ||
            entry.day_status === "weekly_off"
          ) {
            return false;
          }
          return skillMap.get(emp.id)?.has(item.req.process.id) ?? false;
        })
        .sort((a, b) => {
          const ea = entryByEmpDate.get(`${a.id}::${dateStr}`)!;
          const eb = entryByEmpDate.get(`${b.id}::${dateStr}`)!;
          const statusRank = (s: DayStatus) =>
            s === "working" ? 0 : s === "not_required" ? 1 : 2;
          const sr = statusRank(ea.day_status) - statusRank(eb.day_status);
          if (sr !== 0) return sr;

          const podA = a.pod_id === item.req.brand.pod_id ? 0 : 1;
          const podB = b.pod_id === item.req.brand.pod_id ? 0 : 1;
          if (podA !== podB) return podA - podB;

          const profRank = { primary: 0, backup: 1, trainee: 2 };
          const pa = profRank[skillMap.get(a.id)?.get(item.req.process.id) ?? "trainee"];
          const pb = profRank[skillMap.get(b.id)?.get(item.req.process.id) ?? "trainee"];
          if (pa !== pb) return pa - pb;

          return (empMonthlyWorkload.get(a.id) ?? 0) - (empMonthlyWorkload.get(b.id) ?? 0);
        });

      for (const cand of candidates) {
        if (remaining <= 0) break;
        if (
          tryAssignEmployeeToBP(
            cand,
            item.req,
            dateStr,
            item.req.shift_window,
            item.req.workload_units,
            true
          )
        ) {
          remaining--;
        }
      }
    }
  }

  // Run independent validator on the generated roster
  const validation = validateRosterPeriod({
    year: input.year,
    month: input.month,
    employees: input.employees,
    brands: input.brands,
    processes: input.processes,
    brand_processes: input.brand_processes,
    working_rules: input.working_rules,
    employee_skills: input.employee_skills,
    employee_assignments: input.employee_assignments,
    employee_availability: input.employee_availability,
    leave_requests: input.leave_requests,
    public_holidays: input.public_holidays,
    roster_entries: entries,
    roster_assignments: assignments,
  });

  const period: RosterPeriod = {
    id: periodId,
    year: input.year,
    month: input.month,
    version,
    name: input.name ?? `${formatMonthYear(input.year, input.month)} (v${version})`,
    status: validation.is_valid ? "validated" : "draft",
    is_valid: validation.is_valid,
    coverage_score: validation.coverage_score,
    hard_conflict_count: validation.hard_conflict_count,
    soft_conflict_count: validation.soft_conflict_count,
    validation_summary: validation,
    generated_at: nowISO,
    published_at: null,
    published_by: null,
    created_at: nowISO,
    updated_at: nowISO,
  };

  return {
    period,
    entries,
    assignments,
    validation,
  };
}
